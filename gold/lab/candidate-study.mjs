import {createReadStream,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {GoldResearch} from './research-momentum.mjs';
const root=process.argv[2], path=resolve(root,'archive-manifest.json');
const raw=readFileSync(path),m=JSON.parse(raw);
const trainFrom=Date.parse('2026-08-01T00:00:00Z'),split=Date.parse('2026-10-01T00:00:00Z'),to=Date.parse('2026-11-23T00:00:00Z');
const fixed={riskPct:.25,maxDrawdownPct:3,macroFilter:false,calendarVerified:false,commissionUsdPerOz:.05,slippageUsd:.1};
const candidates=[
 {id:'GOLD-001-control',signalMode:'plain',atrMultiple:1.5,targetR:2,lookback:12},
 {id:'GOLD-002-confirmed',signalMode:'confirmed',atrMultiple:1.5,targetR:2,lookback:12},
 {id:'GOLD-003-confirmed-short-target',signalMode:'confirmed',atrMultiple:1.5,targetR:1.25,lookback:12},
 {id:'GOLD-004-pullback',signalMode:'pullback',atrMultiple:1.5,targetR:1.5,lookback:12},
 {id:'GOLD-005-wide-stop',signalMode:'confirmed',atrMultiple:2,targetR:1.25,lookback:12}
];
const hash=createHash('sha256').update(raw).digest('hex');
const clean=(id,x)=>{const {trades,...rest}=x;let gp=0,gl=0,win=0,loss=0;for(const t of trades){if(t.pnl>0){gp+=t.pnl;win++;}else if(t.pnl<0){gl-=t.pnl;loss++;}}return {...rest,id,wins:win,losses:loss,avgWin:win?gp/win:null,avgLoss:loss?gl/loss:null,expectancy:trades.length?x.netPnl/trades.length:null,breakEvenWinRate:win&&loss?(gl/loss)/(gp/win+gl/loss):null};};
async function run(specs,from,end,warmStart,label){
 const engines=specs.map(s=>new GoldResearch({capital:100,from,to:end,config:{...fixed,...s.config}}));
 let count=0,nEval=0;
 const files=m.files.filter(f=>Date.parse(f.date_from)<end&&Date.parse(f.date_to_exclusive)>warmStart);
 for(const f of files){
  if(f.status!=='ok')throw Error('missing archive file');const h=createHash('sha256'),stream=createReadStream(resolve(root,f.path));stream.on('data',b=>h.update(b));
  let header=true,n=0,last=null;
  for await(const line of createInterface({input:stream.pipe(createGunzip()),crlfDelay:Infinity})){
   if(header){if(line!=='timestamp,ask,bid,ask_volume,bid_volume')throw Error('bad CSV');header=false;continue;}
   const i=line.indexOf(','),j=line.indexOf(',',i+1),k=line.indexOf(',',j+1),at=Date.parse(line.slice(0,i).replace(' ','T')+'Z'),ask=Number(line.slice(i+1,j)),bid=Number(line.slice(j+1,k));
   if(!Number.isFinite(at)||bid<=0||ask<bid||last!==null&&at<last)throw Error('bad tick');last=at;n++;
   if(at<warmStart||at>=end)continue;
   count++;if(at>=from)nEval++;
   const q={at,bid,ask};for(const e of engines)e.tick(q);
  }
  if(n!==f.rows||h.digest('hex')!==f.sha256)throw Error('checksum/count mismatch '+f.path);
  console.log(label,f.path,n);
 }
 return {from,end,ticks:count,evaluationTicks:nEval,results:engines.map((e,i)=>clean(specs[i].id,e.finish()))};
}
const specs=candidates.map(({id,...config})=>({id,config}));
console.log('PREDECLARED',JSON.stringify({fixed,candidates,trainFrom,split,to,rule:'highest net return among candidates with positive net, PF >= 1.2, >= 20 training trades, drawdown <= 3%; if none select highest net among >=20 trades for diagnostic only; stress +0.1/oz slippage and +0.05/oz commission per side'}));
const train=await run(specs,trainFrom,split,Date.parse('2026-07-09T00:00:00Z'),'TRAIN');
const ranked=[...train.results].sort((a,b)=>b.returnPct-a.returnPct);
const qualified=ranked.filter(x=>x.returnPct>0&&x.profitFactor>=1.2&&x.tradeCount>=20&&x.maxDrawdownPct<=3);
const choice=qualified[0]||ranked.find(x=>x.tradeCount>=20)||ranked[0];
const selected=specs.find(s=>s.id===choice.id);
console.log('TRAIN_RESULT',JSON.stringify({train,selected:selected.id,qualified:qualified.length>0}));
const evalSpecs=[selected,{id:selected.id+'-stress',config:{...selected.config,slippageUsd:.2,commissionUsdPerOz:.1}},{id:'GOLD-001-control',config:specs[0].config}];
const validation=await run(evalSpecs,split,to,Date.parse('2026-09-10T00:00:00Z'),'VALIDATION');
const out={schema:1,manifestSha256:hash,source:m.source,sourceCommit:m.sourceCommit,train,validation,selected:selected.id,selectedConfig:selected.config,trainingQualified:qualified.length>0,notes:['Development and chronological diagnostic split; previous GOLD-001 results seen across whole period, not a pristine OOS.','No macro calendar; macro-aware promotion remains blocked.','Fractional virtual sizing; broker costs and margin unverified.','No production execution.']};
const dest=resolve(root,'candidate-study-20261124.json');writeFileSync(dest+'.tmp',JSON.stringify(out,null,2));renameSync(dest+'.tmp',dest);console.log('STUDY_RESULT '+JSON.stringify(out));