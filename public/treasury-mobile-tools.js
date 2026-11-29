export function riskEstimate({budget,risk,stop,cost}){
 if(![budget,risk,stop,cost].every(Number.isFinite)||budget<=0||budget>1e8||risk<=0||risk>100||stop<=0||cost<0)throw new RangeError('Enter valid positive budget, risk and stop values, and nonnegative costs.');
 const riskUsd=budget*risk/100,unitRisk=stop+cost,ounces=Math.floor(riskUsd/unitRisk*1000)/1000;
 if(!Number.isFinite(ounces)||ounces<0)throw new RangeError('Invalid sizing');
 return {riskUsd,unitRisk,ounces};
}
export function wickGap({firstHigh,firstLow,thirdHigh,thirdLow}){
 if(![firstHigh,firstLow,thirdHigh,thirdLow].every(v=>Number.isFinite(v)&&v>0)||firstHigh<firstLow||thirdHigh<thirdLow)throw new RangeError('Check the candle high and low values.');
 if(thirdLow>firstHigh)return {direction:'Bullish',lower:firstHigh,upper:thirdLow};
 if(thirdHigh<firstLow)return {direction:'Bearish',lower:thirdHigh,upper:firstLow};
 return null;
}
if(typeof document!=='undefined'){
 const attach=(id,result,fn)=>{
  const form=document.getElementById(id),out=document.getElementById(result);if(!form||!out)return;
  form.addEventListener('submit',e=>{e.preventDefault();try{
   const raw=Object.fromEntries(new FormData(form));if(Object.values(raw).some(v=>String(v).trim()===''))throw new RangeError('Complete every field.');
   out.textContent=fn(Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,Number(v)])));
  }catch(e){out.textContent=e instanceof RangeError?e.message:'Calculation unavailable.';}});
 };
 attach('mobile-risk','mobile-risk-result',x=>{const r=riskEstimate(x);return ['Risk budget: $'+r.riskUsd.toFixed(2),'Estimated risk per oz: $'+r.unitRisk.toFixed(3),'Maximum virtual size: '+r.ounces.toFixed(3)+' oz','Actual loss can exceed the estimate.'].join('\n');});
 attach('mobile-fvg','mobile-fvg-result',x=>{const g=wickGap(x);return g?g.direction+' wick gap: '+g.lower+' to '+g.upper:'No wick gap under this definition.';});
}
