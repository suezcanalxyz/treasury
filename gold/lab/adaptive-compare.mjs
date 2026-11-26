// Matched per-ID evidence from the three replay artifacts; no promotion on missing samples.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export function compareReports(control,candidate,stress){
 const reports=[control,candidate,stress];
 for(const r of reports){if(r.manifestSha256!==control.manifestSha256||r.from!==control.from||r.split!==control.split||r.to!==control.to||r.sampleMs!==control.sampleMs||r.capital!==control.capital)throw Error('Unmatched replay');}
 if(control.stress||candidate.stress||!stress.stress)throw Error('Unexpected stress configuration');
 const ids=control.periods[0].summary.rows.map(r=>r.id);
 const summarize=(r,id)=>{
  const rows=r.periods.map(p=>p.summary.rows.find(x=>x.id===id));
  if(rows.some(x=>!x))throw Error('Missing strategy '+id);
  const sum=k=>rows.reduce((a,x)=>a+(Number.isFinite(x[k])?x[k]:0),0);
  const trades=sum('trades'),wins=sum('wins'),net=sum('realized'),grossWin=sum('grossWin'),grossLoss=sum('grossLoss');
  return {trades,wins,nonWins:trades-wins,winRate:trades?wins/trades:null,net,expectancy:trades?net/trades:null,pf:grossLoss>0?grossWin/grossLoss:null,maxSegmentDD:Math.max(...rows.map(x=>x.maxDD)),periodNet:rows.map(x=>x.realized),externalBlocked:rows.every(x=>x.reason==='external_evidence_unavailable'),open:rows.filter(x=>x.position).length};
 };
 return ids.map(id=>{
  const a=summarize(control,id),b=summarize(candidate,id),c=summarize(stress,id);
  const delta=b.net-a.net;
  const reasons=[];
  if(b.externalBlocked)reasons.push('external_data_missing');
  if(b.trades<100)reasons.push('insufficient_sample');
  if(!(b.expectancy>0))reasons.push('nonpositive_expectancy');
  if(!(b.pf>=1.2))reasons.push('pf_below_threshold_or_undefined');
  if(b.maxSegmentDD>3)reasons.push('drawdown');
  if(!(delta>0))reasons.push('no_matched_improvement');
  if(!(c.expectancy>0))reasons.push('stress_nonpositive');
  if(b.periodNet.some(v=>v<=0))reasons.push('temporal_inconsistency');
  if(b.open||c.open||a.open)reasons.push('open_boundary_positions');
  return {id,control:a,candidate:b,stress:c,delta,expectancyDelta:a.expectancy===null||b.expectancy===null?null:b.expectancy-a.expectancy,status:reasons.length?'not_eligible':'historical_screen_only',reasons};
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [a,b,c,out]=process.argv.slice(2);
 if(!out)throw Error('Usage: control candidate stress output');
 const rows=compareReports(...[a,b,c].map(p=>JSON.parse(readFileSync(p,'utf8'))));
 writeFileSync(out,JSON.stringify({schema:1,validation:'exploratory_only_no_promotion',rows},null,2));
 for(const r of rows)console.log('MATCHED_ID',JSON.stringify(r));
}
