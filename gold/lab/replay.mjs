import {createReadStream,writeFileSync,readFileSync,renameSync} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import {advancePaper} from '../paper.js';
import {GoldResearch,validateGoldConfig} from './momentum.js';
const BASE={timeframe:1,fastPeriod:3,slowPeriod:8,riskPct:.5,maxDrawdownPct:3,stopUsd:5,targetUsd:10,
 maxSpreadUsd:.5,maxSlippageUsd:.1,maxLots:.01,cooldownMinutes:5,macroPauseMinutes:0,
 rules:{entryCondition:'ma_crossover',tradeWindowStart:'00:00',tradeWindowEnd:'23:59',stopMode:'usd',stopValue:5,targetMode:'usd',targetValue:10}};
const argv=process.argv.slice(2);
const opt=k=>{const i=argv.indexOf('--'+k);return i<0?null:argv[i+1];};
const input=opt('ticks'),manifestPath=opt('manifest'),out=opt('out'),from=Date.parse(opt('from')),to=Date.parse(opt('to')),capital=Number(opt('capital')||100);
if(!input||!manifestPath||!out||!Number.isFinite(from)||!Number.isFinite(to)||to<=from||!Number.isFinite(capital)||capital<=0)
 throw Error('Usage: node gold/lab/replay.mjs --ticks data.ndjson.gz --manifest manifest.json --from ISO --to ISO --out result.json [--capital 100] [--calendar calendar.json]');
const rawManifest=readFileSync(manifestPath);
const manifest=JSON.parse(rawManifest);
if(manifest.symbol!=='XAUUSD'||!['dukascopy','mt5'].includes(manifest.source)||!Array.isArray(manifest.hours))throw Error('Invalid provenance');
if(from<Date.parse(manifest.fromUtc)||to>Date.parse(manifest.toUtc))throw Error('Requested interval outside archive');
const calendar=opt('calendar')?JSON.parse(readFileSync(opt('calendar'),'utf8')):null;
const verified=calendar?.verified===true&&Date.parse(calendar.coverageFrom)<=from&&Date.parse(calendar.coverageTo)>=to&&Array.isArray(calendar.events)
 &&calendar.events.every(e=>Number.isFinite(e.scheduledAt)&&Number.isFinite(e.knownAt)&&e.source&&e.knownAt<=e.scheduledAt);
const events=verified?calendar.events:[];
const draft=opt('draft')?JSON.parse(readFileSync(opt('draft'),'utf8')):null;
const config=draft?validateGoldConfig({...((draft.payload||draft).config||{}),calendarVerified:false,macroFilter:true}):{};
const spec=manifest.source==='mt5'?manifest.contract:null;
const brokerSizing=spec&&[spec.trade_contract_size,spec.volume_min,spec.volume_step,spec.volume_max].every(x=>Number.isFinite(x)&&x>0)?{contractOz:spec.trade_contract_size,minOz:spec.trade_contract_size*spec.volume_min,stepOz:spec.trade_contract_size*spec.volume_step,maxLots:Math.min(.01,spec.volume_max),allowFractional:false}:null;
const variants=[
 new GoldResearch({capital,from,to,config:{macroFilter:false}}),
 new GoldResearch({capital,from,to,events,config:{calendarVerified:Boolean(verified)}}),
 new GoldResearch({capital,from,to,config:{macroFilter:false,slippageUsd:.2}}),
 new GoldResearch({capital,from,to,config:{macroFilter:false,...(brokerSizing||{allowFractional:false,minOz:1,stepOz:1})}}),
 ...(draft?[new GoldResearch({capital,from,to,events,config:{...config,macroFilter:true,calendarVerified:Boolean(verified)}}),new GoldResearch({capital,from,to,config:{...config,macroFilter:false,calendarVerified:false}})]:[])
];
let previous=null,first=null,last=null,n=0,inRange=0,spreadTotal=0,baseline=null,baseTrades=[],previousCount=0,baseDD=0;
let maxGap=0,firstAsk=null,lastBid=null;
const reaction=events.filter(e=>e.scheduledAt>=from&&e.scheduledAt<to).map(e=>({event:e,pre:null,samples:{},max:null,min:null,maxSpread:0}));
const activeReaction=()=>reaction.filter(r=>last>=r.event.scheduledAt-60*60000&&last<=r.event.scheduledAt+60*60000);
const archiveHash=createHash('sha256');
const rawTicks=createReadStream(input);
rawTicks.on('data',chunk=>archiveHash.update(chunk));
const stream=rawTicks.pipe(createGunzip());
for await(const line of createInterface({input:stream,crlfDelay:Infinity})){
 const q=JSON.parse(line);
 if(![q.at,q.bid,q.ask].every(Number.isFinite)||q.bid<=0||q.ask<q.bid||(previous!=null&&q.at<previous))throw Error('Invalid or unsorted tick');
 if(q.at<Date.parse(manifest.fromUtc)||q.at>=Date.parse(manifest.toUtc))throw Error('Tick outside manifest');
 n++;first??=q.at;last=q.at;if(previous!=null)maxGap=Math.max(maxGap,q.at-previous);previous=q.at;
 if(q.at>=to)continue;
 for(const v of variants)v.tick(q);
 if(q.at<from)continue;
 inRange++;spreadTotal+=q.ask-q.bid;firstAsk??=q.ask;lastBid=q.bid;
 baseline=advancePaper(baseline,BASE,capital,{...q,symbol:'XAUUSD'},q.at);
 if(baseline.tradeCount>previousCount){baseTrades.push(baseline.trades[0]);previousCount=baseline.tradeCount;}
 baseDD=Math.max(baseDD,100*(baseline.peak-baseline.equity)/baseline.peak);
 for(const r of activeReaction()){
  const dt=q.at-r.event.scheduledAt,mid=(q.bid+q.ask)/2;
  if(dt<0){r.pre={at:q.at,mid};continue;}
  r.max=r.max==null?mid:Math.max(r.max,mid);r.min=r.min==null?mid:Math.min(r.min,mid);r.maxSpread=Math.max(r.maxSpread,q.ask-q.bid);
  for(const m of [1,5,15,30,60])if(dt>=m*60000&&dt<=m*60000+60000&&!r.samples[m])r.samples[m]={at:q.at,mid};
 }
}
const archiveSha256=archiveHash.digest('hex');
if(manifest.source==='mt5'&&(!/^[a-f0-9]{64}$/.test(manifest.archiveSha256||'')||archiveSha256!==manifest.archiveSha256))throw Error('MT5 archive checksum mismatch or missing');
if(manifest.archiveSha256&&archiveSha256!==manifest.archiveSha256)throw Error('Archive checksum mismatch');
if(!inRange)throw Error('No ticks in requested test interval');
const manifestCount=manifest.hours.reduce((s,h)=>s+Number(h.ticks||0),0);
if(n!==manifestCount)throw Error('Exported tick count does not match manifest');
const missing=manifest.hours.filter(h=>h.status!=='ok');
const result={schema:1,source:manifest.source,symbol:'XAUUSD',from,to,
 archiveSha256,manifestSha256:createHash('sha256').update(rawManifest).digest('hex'),coverage:{first,last,ticks:n,inRange,missingHours:missing.length,errorHours:missing.filter(h=>h.status==='error').length,maxGapMs:maxGap,avgSpread:spreadTotal/inRange},
 calendar:{verified:Boolean(verified),eventCount:events.length},
 draft:draft?{id:draft.id||null,sha256:createHash('sha256').update(readFileSync(opt('draft'))).digest('hex')}:null,
 benchmark:{cashReturnPct:0,goldBuyHoldReturnPct:100*(lastBid-firstAsk)/firstAsk},
 brokerSizing:brokerSizing?'reported_contract':'hypothetical_1oz_minimum',
 baseline:{strategy:'SMA3/8 M1 original engine',settings:BASE,capital,equity:baseline.equity,realized:baseline.realized,returnPct:100*(baseline.equity-capital)/capital,
 maxDrawdownPct:baseDD,tradeCount:baseTrades.length,trades:baseTrades,openPosition:baseline.position||null,endPolicy:'mark_to_market_not_forced_close'},
 variants:variants.map(v=>v.finish()),
 eventReactions:reaction.map(r=>({...r,returnsPct:Object.fromEntries(Object.entries(r.samples).filter(()=>r.pre&&r.event.scheduledAt-r.pre.at<=60000).map(([k,v])=>[k,100*(v.mid/r.pre.mid-1)]))})),
 warnings:['Research only; no execution','Baseline is marked at sample end while GOLD-001 is closed; compare with caution','Missing hours are not inferred as market closures',...(manifest.source==='dukascopy'?['Public source is not the MT5 broker; validate separately']:['MT5 archive may be sampled; verify source completeness']),'Aug–Nov 2026 is development sample; independent out-of-sample still required',...(!verified?['Macro-filtered variant refuses new entries without a verified historical calendar']:[])]};
writeFileSync(out+'.tmp',JSON.stringify(result,null,2));renameSync(out+'.tmp',out);
console.log(JSON.stringify({coverage:result.coverage,calendar:result.calendar,baseline:{returnPct:result.baseline.returnPct,tradeCount:result.baseline.tradeCount},variants:result.variants.map(({trades,...r})=>r)},null,2));
