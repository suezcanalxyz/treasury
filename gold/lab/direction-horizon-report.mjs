import {readFileSync,writeFileSync} from 'node:fs';
const dir=process.argv[2];if(!dir)throw Error('Usage: direction-horizon-report.mjs reports');
const read=arm=>JSON.parse(readFileSync(dir+'/'+arm+'.json','utf8'));
const control=read('control'),stressControl=read('control_stress'),results=[];
const comparable=r=>{for(const k of ['manifestSha256','from','split','to','sampleMs','capital'])if(r[k]!==control[k])throw Error('Unmatched '+k);if(!r.forensicSubset)throw Error('Subset mismatch');};
const summarise=(r,id)=>{comparable(r);return r.periods.map(p=>{const x=p.summary.rows.find(y=>y.id===id);if(!x)throw Error('Missing '+id);return {phase:p.phase,n:x.trades,net:x.realized,pf:x.grossLoss>0?x.grossWin/x.grossLoss:null,expectancy:x.trades?x.realized/x.trades:null,dd:x.maxDD,open:!!x.position};});};
for(const direction of ['same','reverse'])for(const minutes of [15,30,60]){
 const arm=direction+'_'+minutes,normal=read(arm),stress=read(arm+'_stress');
 if(normal.stress||!stress.stress||stressControl.stress!==true||control.stress||normal.directionHorizon?.direction!==direction||normal.directionHorizon?.minutes!==minutes||JSON.stringify(normal.directionHorizon)!==JSON.stringify(stress.directionHorizon))throw Error('Arm mismatch');
 for(const row of control.periods[0].summary.rows){
  const id=row.id,base=summarise(control,id),baseStress=summarise(stressControl,id),n=summarise(normal,id),s=summarise(stress,id);
  const passed=n.every(x=>x.n>=30&&x.net>0&&x.pf>=1.2&&x.dd<=3&&!x.open)&&s.every(x=>x.n>=20&&x.net>0&&!x.open)&&n.every((x,i)=>x.net>base[i].net)&&s.every((x,i)=>x.net>baseStress[i].net);
  const result={id,direction,minutes,control:base,controlStress:baseStress,normal:n,stress:s,historicalScreen:passed};
  results.push(result);console.log('HORIZON_RESULT',JSON.stringify(result));
 }
}
writeFileSync(dir+'/direction-horizon-summary.json',JSON.stringify({schema:1,validation:'exploratory_no_promotion',results},null,2));
