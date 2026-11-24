// Replay verified third-party weekly CSV.gz archives without fabricating quotes.
// Read-only. Source is not broker-specific; no orders or paper-session mutations.
import {createReadStream,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import {resolve,dirname,basename} from 'node:path';
import {GoldResearch} from './momentum.js';
import {advancePaper} from '../paper.js';
import {researchGate} from './gates.js';
const argv=process.argv.slice(2),opt=k=>{const i=argv.indexOf('--'+k);return i<0?null:argv[i+1];};
const manifestPath=opt('manifest'),out=opt('out'),from=Date.parse(opt('from')),to=Date.parse(opt('to')),capital=Number(opt('capital')||100);
if(!manifestPath||!out||!Number.isFinite(from)||!Number.isFinite(to)||from>=to||!Number.isFinite(capital)||capital<=0)throw Error('Usage: --manifest path --from ISO --to ISO --out path [--capital 100]');
const raw=readFileSync(manifestPath),m=JSON.parse(raw);
if(m.schema!==2||m.source!=='dukascopy_third_party_archive'||m.symbol!=='XAUUSD'||!Array.isArray(m.files)||from<Date.parse(m.fromUtc)||to>Date.parse(m.toUtc))throw Error('Invalid archive range');
const files=m.files.filter(f=>Date.parse(f.date_from)<to);
if(!files.length||files.some(f=>f.status!=='ok'||!Number.isInteger(f.rows)||f.rows<=0||basename(f.path)!==f.path||!/^[a-f0-9]{64}$/.test(f.sha256)))throw Error('Archive incomplete');
for(let i=1;i<files.length;i++)if(files[i-1].date_to_exclusive!==files[i].date_from)throw Error('Noncontiguous files');
const BASE={timeframe:1,fastPeriod:3,slowPeriod:8,riskPct:.5,maxDrawdownPct:3,stopUsd:5,targetUsd:10,maxSpreadUsd:.5,maxSlippageUsd:.1,maxLots:.01,cooldownMinutes:5,macroPauseMinutes:0,rules:{entryCondition:'ma_crossover',tradeWindowStart:'00:00',tradeWindowEnd:'23:59',stopMode:'usd',stopValue:5,targetMode:'usd',targetValue:10}};
const variants=[new GoldResearch({capital,from,to,config:{macroFilter:false}}),new GoldResearch({capital,from,to,config:{macroFilter:false,slippageUsd:.2,commissionUsdPerOz:.05}}),new GoldResearch({capital,from,to,config:{macroFilter:true,calendarVerified:false}})];
let baseline=null,baseDD=0,ticks=0,first=null,last=null,inRange=0,avgSpread=0,firstAsk=null,lastBid=null,warmupReady=false,hasEvaluation=false,maxGap=0,maxActiveGap=0,baseWins=0,baseLoss=0,baseGP=0,baseGL=0,basePrev=0;
const gaps=[];const DAY=86400000;
for(const f of files){
 const path=resolve(dirname(manifestPath),f.path),hash=createHash('sha256');
 // Validate compressed bytes on the stream before results are persisted.
 const input=createReadStream(path);input.on('data',b=>hash.update(b));
 let n=0,header=false;
 for await(const line of createInterface({input:input.pipe(createGunzip()),crlfDelay:Infinity})){
  if(!header){if(line!=='timestamp,ask,bid,ask_volume,bid_volume')throw Error('Invalid CSV header');header=true;continue;}
  const i=line.indexOf(','),j=line.indexOf(',',i+1),k=line.indexOf(',',j+1);
  const at=Date.parse(line.slice(0,i).replace(' ','T')+'Z'),ask=Number(line.slice(i+1,j)),bid=Number(line.slice(j+1,k));
  if(!Number.isFinite(at)||!(bid>0&&ask>=bid)||last!==null&&at<last)throw Error('Invalid/out-of-order tick');
  if(last!==null){const gap=at-last;maxGap=Math.max(maxGap,gap);if(gap>60000&&gap<6*3600000){maxActiveGap=Math.max(maxActiveGap,gap);if(gaps.length<200)gaps.push({from:last,to:at,ms:gap});}}
  first??=at;last=at;n++;ticks++;
  if(at>=to)continue;
  if(at>=from&&!hasEvaluation){warmupReady=variants[0].b4.n>=50;hasEvaluation=true;}
  const q={at,bid,ask};for(const v of variants)v.tick(q);
  if(at<from)continue;
  inRange++;avgSpread+=ask-bid;firstAsk??=ask;lastBid=bid;
  baseline=advancePaper(baseline,BASE,capital,{...q,symbol:'XAUUSD'},at,{mutable:true});
  if(baseline.tradeCount>basePrev){const pnl=baseline.trades[0].pnl;basePrev=baseline.tradeCount;if(pnl>0){baseWins++;baseGP+=pnl;}else if(pnl<0){baseLoss++;baseGL-=pnl;}}
  baseDD=Math.max(baseDD,100*(baseline.peak-baseline.equity)/baseline.peak);
 }
 if(n!==f.rows||hash.digest('hex')!==f.sha256)throw Error('File digest/count mismatch: '+f.path);
 console.log('REPLAY_FILE',f.path,n);
}
if(!inRange||!baseline)throw Error('No evaluation data');
const [candidate,stress,macro]=variants.map(v=>v.finish());
const base={strategy:'SMA3/8 M1',capital,equity:baseline.equity,realized:baseline.realized,returnPct:100*(baseline.equity-capital)/capital,maxDrawdownPct:baseDD,tradeCount:baseline.tradeCount,profitFactor:baseGL?baseGP/baseGL:null,winRate:baseline.tradeCount?baseWins/baseline.tradeCount:null,openPosition:baseline.position||null};
const report={schema:2,source:m.source,sourceCommit:m.sourceCommit,symbol:'XAUUSD',from,to,manifestSha256:createHash('sha256').update(raw).digest('hex'),coverage:{ticks,inRange,first,last,allFilesVerified:true,sessionCoverageVerified:false,warmupReady,avgSpread:avgSpread/inRange,maxGapMs:maxGap,maxActiveGapMs:maxActiveGap,gapsSample:gaps},calendar:{verified:false},brokerSizing:'hypothetical_fractional',candidate,stress,macro,baseline:base,benchmark:{cashReturnPct:0,goldBuyHoldReturnPct:100*(lastBid-firstAsk)/firstAsk},warnings:['Development only; independent OOS not established','Publisher archive not broker-specific','Candidate positions closed at end; baseline marked at end','Missing session coverage requires review','Macro gate fail-closed; no orders']};
report.gate=researchGate(report);
writeFileSync(out+'.tmp',JSON.stringify(report));renameSync(out+'.tmp',out);
const summary=x=>Object.fromEntries(Object.entries(x).filter(([k])=>k!=='trades'&&k!=='config'));
console.log('REPLAY_SUMMARY '+JSON.stringify({...report,candidate:summary(candidate),stress:summary(stress),macro:summary(macro),coverage:{...report.coverage,gapsSample:undefined}}));
