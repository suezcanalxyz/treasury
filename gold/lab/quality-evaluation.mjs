// Report only the later segment where the frozen gate is active.
import {readFileSync,writeFileSync} from 'node:fs';
const [a,b,c,out]=process.argv.slice(2);
const reports=[a,b,c].map(p=>JSON.parse(readFileSync(p,'utf8')));
const [control,candidate,stress]=reports;
for(const r of reports)if(r.manifestSha256!==control.manifestSha256||r.from!==control.from||r.split!==control.split||r.to!==control.to||r.sampleMs!==control.sampleMs)throw Error('Unmatched data');
if(control.qualityGate===true||!candidate.qualityGate||!stress.qualityGate||!stress.stress)throw Error('Unmatched quality configurations');
const summary=r=>{
 const s=r.periods.find(p=>p.phase==='later').summary,rows=s.rows;
 const sum=k=>rows.reduce((a,x)=>a+x[k],0);
 const trades=sum('trades'),net=sum('realized'),loss=sum('grossLoss');
 return {trades,net,expectancy:trades?net/trades:null,pf:loss>0?sum('grossWin')/loss:null,markedNet:s.equity-s.allocated,open:s.open,rows:rows.map(x=>({id:x.id,trades:x.trades,net:x.realized,pf:x.profitFactor,winRate:x.winRate,decisions:x.decisions,lastQualityEvidence:x.lastQualityEvidence??null}))};
};
const result={scope:'later_segment_only',validation:'historical_exploratory',control:summary(control),candidate:summary(candidate),stress:summary(stress)};
writeFileSync(out,JSON.stringify(result,null,2));console.log('QUALITY_RESULT',JSON.stringify(Object.fromEntries(['control','candidate','stress'].map(k=>[k,Object.fromEntries(Object.entries(result[k]).filter(([p])=>p!=='rows'))]))));
