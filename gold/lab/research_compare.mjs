// Read only; comparison metrics, no automated promotion.
import {readFileSync,writeFileSync} from 'node:fs';
const [basePath,v2Path,v3Path,stressPath,out]=process.argv.slice(2);
if(!out)throw Error('Supply baseline V2 V3 V3-stress and output paths');
const reports=[basePath,v2Path,v3Path,stressPath].map(p=>JSON.parse(readFileSync(p)));
const [base,v2,v3,stress]=reports;
for(const r of reports)if(r.manifestSha256!==base.manifestSha256||r.from!==base.from||r.to!==base.to||r.split!==base.split||r.capital!==base.capital||r.evalTicks!==base.evalTicks)throw Error('Incomparable reports');
if(base.variant!=='baseline'||v2.variant!=='v2_matched'||v3.variant!=='v3'||stress.variant!=='v3'||!stress.stress||base.stress||v2.stress||v3.stress)throw Error('Unexpected trial arms');
const rows=[];
for(let i=0;i<base.periods.length;i++)for(const b of base.periods[i].summary.rows){
 const find=r=>r.periods[i].summary.rows.find(x=>x.id===b.id);
 const metrics=x=>({trades:x.trades,wins:x.wins,winRate:x.winRate,profitFactor:x.profitFactor,realized:x.realized,returnPct:x.returnPct,maxDD:x.maxDD,expectancy:x.expectancy,open:!!x.position,grossWin:x.grossWin,grossLoss:x.grossLoss,decisions:x.decisions});
 const c=find(v3),s=find(stress),v=find(v2);
 rows.push({phase:base.periods[i].phase,id:b.id,external:b.external,baseline:metrics(b),v2:metrics(v),v3:metrics(c),stress:metrics(s),winRateChange:c.trades&&v.trades?c.winRate-v.winRate:null,screeningPass:!b.external&&c.trades>=100&&c.realized>0&&c.profitFactor>=1.2&&c.maxDD<=3&&c.returnPct>Math.max(0,b.returnPct,v.returnPct)&&s.realized>0&&s.profitFactor>=1&&s.maxDD<=3});
}
const report={schema:1,from:base.from,split:base.split,to:base.to,manifestSha256:base.manifestSha256,evalTicks:base.evalTicks,validation:'exploratory_only',rows};
writeFileSync(out,JSON.stringify(report,null,2));console.log('COMPARISON',JSON.stringify({evalTicks:base.evalTicks,passes:rows.filter(r=>r.screeningPass).map(r=>({id:r.id,phase:r.phase,winRate:r.v3.winRate,PF:r.v3.profitFactor,trades:r.v3.trades}))}));
