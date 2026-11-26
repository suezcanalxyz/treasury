import {FORENSIC_IDS,horizonConfig} from './direction-horizon.mjs';
// Research replay: same Arena engine, raw archive bid/ask, no macro or live orders.
import {createReadStream,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {createGunzip} from 'node:zlib';import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';import {resolve,dirname,basename} from 'node:path';
import {INTRABAR_STRATEGIES} from './intrabar.mjs';
import {OPTIMIZED_STRATEGIES,ADAPTIVE_STRATEGIES} from './optimized-profile.mjs';
import {V3_CHALLENGERS} from './challengers-v3.mjs';
import {CHALLENGERS,MATCHED_CHALLENGERS} from './challengers-v2.mjs';
import {parseObservationBundle,observationCursor} from './market-observations.mjs';
import {STRATEGIES} from './strategy-library.mjs';import {advanceArena,createArena,arenaSummary} from './arena.mjs';
const args=process.argv.slice(2),opt=k=>args.includes(k)?args[args.indexOf(k)+1]:null;
const manifest=opt('--manifest'),out=opt('--out'),from=Date.parse(opt('--from')),split=Date.parse(opt('--split')),to=Date.parse(opt('--to'));
if(!manifest||!out||![from,split,to].every(Number.isFinite)||!(from<split&&split<to))throw Error('Usage: --manifest path --out path --from ISO --split ISO --to ISO');
const raw=readFileSync(manifest),m=JSON.parse(raw),sha=x=>createHash('sha256').update(x).digest('hex');
if(m.schema!==2||m.source!=='dukascopy_third_party_archive'||m.symbol!=='XAUUSD'||from<Date.parse(m.fromUtc)||to>Date.parse(m.toUtc))throw Error('Invalid manifest');
const externalPath=opt('--external-context'),externalRaw=externalPath?readFileSync(externalPath):null,externalRows=externalRaw?parseObservationBundle(JSON.parse(externalRaw)):[],externalAt=observationCursor(externalRows);
const warmFrom=from-21*86400000,files=m.files.filter(f=>Date.parse(f.date_to_exclusive)>warmFrom&&Date.parse(f.date_from)<to);
if(!files.length||files.some(f=>f.status!=='ok'||basename(f.path)!==f.path||!/^[a-f0-9]{64}$/.test(f.sha256)))throw Error('Incomplete archive');
for(let i=1;i<files.length;i++)if(files[i-1].date_to_exclusive!==files[i].date_from)throw Error('Noncontiguous files');
if(['--v2','--v2-matched','--v3','--optimized','--adaptive','--intrabar-only','--intrabar-all'].filter(x=>args.includes(x)).length>1)throw Error('Choose a single variant');
const stress=args.includes('--stress');
const variant=args.includes('--intrabar-only')?'intrabar_only':args.includes('--intrabar-all')?'intrabar_all':args.includes('--adaptive')?'adaptive':args.includes('--optimized')?'optimized':args.includes('--v3')?'v3':args.includes('--v2-matched')?'v2_matched':args.includes('--v2')?'v2':'baseline';
const definitions=variant==='intrabar_only'?INTRABAR_STRATEGIES:variant==='intrabar_all'?[...ADAPTIVE_STRATEGIES,...INTRABAR_STRATEGIES]:variant==='adaptive'?ADAPTIVE_STRATEGIES:variant==='optimized'?OPTIMIZED_STRATEGIES:variant==='v3'?V3_CHALLENGERS:variant==='v2'?CHALLENGERS:variant==='v2_matched'?MATCHED_CHALLENGERS:null;
const direction=opt('--direction'),horizon=opt('--horizon'),challenger=direction||horizon?horizonConfig(direction,Number(horizon)):null;
if(challenger&&(!args.includes('--forensic-subset')||variant!=='intrabar_all'||args.includes('--shadow-learning')||args.includes('--quality-gate')||args.includes('--intermarket-gate')))throw Error('Use isolated forensic subset for matched direction/horizon test');
const ids=(definitions??STRATEGIES).map(x=>x.id).filter(id=>!args.includes('--forensic-subset')||FORENSIC_IDS.includes(id)),capital=100,periods=[],sampleMs=args.includes('--sample-2s')?2000:0;let state=null,shadow=null,phase=-1,ticks=0,evalTicks=0,processedTicks=0,last=null,lastSampleBucket=null;
const shadowLearning=args.includes('--shadow-learning'),qualityGate=args.includes('--quality-gate'),familyExits=args.includes('--family-exits');
if(qualityGate&&!shadowLearning)throw Error('Quality gate requires independent shadow learning');
if(shadowLearning&&(!args.includes('--learning-rank')||!['adaptive','intrabar_only','intrabar_all'].includes(variant)))throw Error('Shadow learning requires adaptive ranked replay');
function transition(at,next){
 if(state&&phase>=0)periods.push({phase:phase===0?'development':'later',from:phase===0?from:split,to:phase===0?split:to,summary:arenaSummary(state),...(state.researchTradeTrace?{tradeTrace:state.tradeTrace??[]}:{}),...(shadow?{shadowEvidence:shadow.legs.map(l=>({id:l.id,trades:l.trades,model:l.marketLearning??{},open:!!l.position}))}:{})});
 const shadowModels=shadow&&phase===0&&next===1?Object.fromEntries(shadow.legs.map(l=>[l.id,structuredClone(l.marketLearning??{})])):{};
 const seed=state?Object.fromEntries(Object.entries(state.bars).map(([k,b])=>[k,b.closed])):{};
 state=createArena({ids,capital,at,seed,definitions});if(variant==='v2')state.researchUnlimitedTrades=true;if(['v2_matched','v3','optimized','adaptive','intrabar_only','intrabar_all'].includes(variant))state.researchMatchedRisk=true;if(['adaptive','intrabar_only','intrabar_all'].includes(variant))state.adaptivePolicy='adaptive_v1';state.researchRegimeGate=args.includes('--market-regime');state.researchLearningRank=args.includes('--learning-rank');state.researchTradeTrace=args.includes('--trade-trace');state.researchHorizonConfig=challenger;state.researchCostStress=stress;state.researchFamilyExits=familyExits;state.researchIntermarketGate=args.includes('--intermarket-gate');state.researchMacroConditioning=args.includes('--macro-conditioning');state.barBasis='archive_bid';state.mode='historical_price_only';
 if(next<0)state.legs=[];
 if(shadowLearning&&next>=0&&next<2){
  shadow=createArena({ids,capital,at,seed,definitions});
  shadow.mode='historical_price_only';shadow.barBasis='archive_bid';shadow.adaptivePolicy='adaptive_v1';shadow.researchMatchedRisk=true;
  shadow.researchCostStress=stress;shadow.researchFamilyExits=familyExits;shadow.researchIntermarketGate=state.researchIntermarketGate;shadow.researchMacroConditioning=state.researchMacroConditioning;shadow.researchRegimeGate=state.researchRegimeGate;shadow.researchShadowIndependent=true;
  for(const l of shadow.legs)l.marketLearning=shadowModels[l.id]??{};
  state.researchShadowModels=Object.fromEntries(shadow.legs.map(l=>[l.id,l.marketLearning]));
  // Evaluation uses the pre-split frozen training model, never its later outcomes.
  if(qualityGate&&next===1){state.researchQualityGate=true;state.researchFrozenModels=structuredClone(shadowModels);}
 }else shadow=null;
 phase=next;
}
console.log('PREDECLARED',JSON.stringify({variant,stress,from,split,to,capital,ids,source:m.source,manifestSha256:sha(raw)}));
for(const f of files){
 const input=createReadStream(resolve(dirname(manifest),f.path)),h=createHash('sha256');input.on('data',b=>h.update(b));let n=0,header=false;
 for await(const line of createInterface({input:input.pipe(createGunzip()),crlfDelay:Infinity})){
  if(!header){if(line!=='timestamp,ask,bid,ask_volume,bid_volume')throw Error('CSV header');header=true;continue;}
  const i=line.indexOf(','),j=line.indexOf(',',i+1),k=line.indexOf(',',j+1),at=Date.parse(line.slice(0,i).replace(' ','T')+'Z'),ask=Number(line.slice(i+1,j)),bid=Number(line.slice(j+1,k));
  if(!Number.isFinite(at)||!(bid>0&&ask>=bid)||last!==null&&at<last)throw Error('Invalid ticks');last=at;n++;ticks++;
  if(at>=to)continue;
  const next=at<from?-1:at<split?0:1;
  if(!state||phase!==next)transition(at-1,next);
  if(next>=0)evalTicks++;
  if(sampleMs){const bucket=Math.floor(at/sampleMs);if(bucket===lastSampleBucket)continue;lastSampleBucket=bucket;}
  if(next>=0)processedTicks++;
  if(externalRaw){const context=externalAt(at);for(const target of [state,shadow].filter(Boolean)){target.researchExternal=context.external;target.researchMacro=context.macro;target.researchDailyContext=context.daily;}}
  // Shadow labels mature only on observed exits. No shared capital, fills or portfolio exposure.
  if(shadow)advanceArena(shadow,{at,bid,ask});
  advanceArena(state,{at,bid,ask});
 }
 if(n!==f.rows||h.digest('hex')!==f.sha256)throw Error('Archive integrity failure '+f.path);
 console.log('FILE',f.path,n);
}
if(!state||phase!==1)throw Error('Missing later period');transition(to,2);
const report={schema:1,kind:'arena_replay',variant,stress,forensicSubset:args.includes('--forensic-subset'),directionHorizon:challenger,marketRegime:args.includes('--market-regime'),learningRank:args.includes('--learning-rank'),shadowLearning,qualityGate,familyExits,tradeTrace:args.includes('--trade-trace'),intermarketGate:args.includes('--intermarket-gate'),macroConditioning:args.includes('--macro-conditioning'),externalContextSha256:externalRaw?sha(externalRaw):null,externalObservations:externalRows.length,riskPolicy:variant==='v2'?'exploratory_1pct_relaxed_limits':'original_per_strategy_risk_and_limits',validation:'internal_exploratory_only',source:m.source,sourceCommit:m.sourceCommit,manifestSha256:sha(raw),ticks,evalTicks,processedTicks,sampleMs,from,split,to,capital,periods,warnings:['Publisher mirror, not independent broker verified','No independent out-of-sample claim; dates may have been inspected','No verified macro/market calendar; seven external strategies blocked','Virtual fractional unlevered size; not broker-lot simulation','Open marks retained at segment boundaries; no artificial fills','No Auto or live approval']};
writeFileSync(out+'.tmp',JSON.stringify(report));renameSync(out+'.tmp',out);
for(const p of periods){const r=p.summary;console.log('MACRO_COVERAGE',p.phase,JSON.stringify(r.macroCoverage));console.log('INTERMARKET_COVERAGE',p.phase,JSON.stringify(r.intermarketCoverage));console.log('PERIOD',p.phase,'trades',r.trades,'equity',r.equity,'open',r.open,'quotes',r.quotes);console.log('LEADERS',JSON.stringify(r.rows.filter(x=>x.trades>0).sort((a,b)=>b.returnPct-a.returnPct).slice(0,6).map(x=>({id:x.id,trades:x.trades,returnPct:x.returnPct,profitFactor:x.profitFactor,winRate:x.winRate,maxDD:x.maxDD}))));}
