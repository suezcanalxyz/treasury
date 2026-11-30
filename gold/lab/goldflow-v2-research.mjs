// GoldFlow V2 research-only primitives; not wired into execution. Source: oussema-soltane/goldflow@61642b02b97452451ec5464ce1ca81f296c7637f. No broker calls.
export function wilderADX(bars,period=14){
 if(!Number.isInteger(period)||period<2)throw new Error('period');
 const out=Array(bars.length).fill(null);let tr=0,p=0,m=0,dxs=[],adx=null;
 for(let i=1;i<bars.length;i++){
  const a=bars[i-1],b=bars[i];if(![a.high,a.low,a.close,b.high,b.low,b.close].every(Number.isFinite)||b.high<b.low||a.high<a.low)throw new Error('invalid OHLC');
  const up=b.high-a.high,dn=a.low-b.low,t=Math.max(b.high-b.low,Math.abs(b.high-a.close),Math.abs(b.low-a.close)),plus=up>dn&&up>0?up:0,minus=dn>up&&dn>0?dn:0;
  if(i<=period){tr+=t;p+=plus;m+=minus;if(i<period)continue;}else{tr=tr-tr/period+t;p=p-p/period+plus;m=m-m/period+minus;}
  const dx=p+m>0?100*Math.abs(p-m)/(p+m):0;
  if(adx===null){dxs.push(dx);if(dxs.length===period)adx=dxs.reduce((s,x)=>s+x,0)/period;}else adx=(adx*(period-1)+dx)/period;
  out[i]=adx;
 }
 return out;
}

export function wilderATR(bars,period=14){
 if(!Number.isInteger(period)||period<2)throw new Error('period');
 const out=Array(bars.length).fill(null);let seed=0,atr=null;
 for(let i=0;i<bars.length;i++){const b=bars[i],prev=bars[i-1]?.close??b.close;if(![b.high,b.low,b.close,prev].every(Number.isFinite)||b.high<b.low)throw new Error('OHLC');const t=Math.max(b.high-b.low,Math.abs(b.high-prev),Math.abs(b.low-prev));if(i<period){seed+=t;if(i===period-1)atr=seed/period;}else atr=(atr*(period-1)+t)/period;out[i]=atr;}
 return out;
}

export function candidateGate(c){
 const reject=reason=>({ok:false,reason});
 if(!c||!['long','short'].includes(c.side)||!['BOS','CHoCH'].includes(c.breakType)||c.mitigated!==true)return reject('structure');
 const {signalClose,entryTime,h4Available,d1Available,structureAvailable,obAvailable,adx,atr}=c;
 if(![signalClose,entryTime,h4Available,d1Available,structureAvailable,obAvailable,adx,atr].every(Number.isFinite)||entryTime!==signalClose||structureAvailable>signalClose||obAvailable>signalClose||h4Available>entryTime||d1Available>entryTime||atr<=0)return reject('missing_or_noncausal_context');
 if(c.h4!==c.side||c.d1!==c.side)return reject('htf');
 if(adx<=22)return reject('adx');
 const dt=new Date(entryTime);if(!Number.isFinite(dt.getTime())||[0,6].includes(dt.getUTCDay())||dt.getUTCHours()<7||dt.getUTCHours()>=17)return reject('session');
 if(c.newsCoverageVerified!==true||!Array.isArray(c.newsTimes)||!c.newsTimes.every(Number.isFinite))return reject('news_unverified');
 if(c.newsTimes.some(t=>Math.abs(t-entryTime)<=1800000))return reject('news_blackout');
 return {ok:true};
}

export function openResearchPosition(c,q,account,spec){
 const gate=candidateGate(c);if(!gate.ok)return gate;
 const reject=reason=>({ok:false,reason});
 if(!q||q.at!==c.entryTime||![q.bid,q.ask,account?.equity,account?.dayStart,account?.dayPnl,spec?.contractSize,spec?.lotStep,spec?.minLot,spec?.maxLot,spec?.commissionRoundtrip].every(Number.isFinite)||q.ask<q.bid||q.bid<=0||account.equity<=0||account.dayStart<=0||spec.contractSize<=0||spec.minLot<=0||spec.lotStep<=0||spec.maxLot<spec.minLot||spec.commissionRoundtrip<0||account.openCount!==0||account.halted!==false||spec.verified!==true)return reject('account_or_execution_metadata');
 if(![c.obLow,c.obHigh,c.swingLow,c.swingHigh].every(Number.isFinite)||c.obHigh<c.obLow||c.swingHigh<c.swingLow)return reject('structure_prices');
 const sign=c.side==='long'?1:-1,slip=.05;
 const entry=sign===1?q.ask+slip:q.bid-slip,stop=sign===1?Math.min(c.obLow,c.swingLow)-1.5*c.atr:Math.max(c.obHigh,c.swingHigh)+1.5*c.atr;
 const R=sign*(entry-stop);if(R<=0||(sign===1?stop>=q.bid:stop<=q.ask))return reject('invalid_stop');
 const remaining=account.dayStart*.02+account.dayPnl;
 const budget=Math.min(account.equity*.005,remaining);if(budget<=0)return reject('daily_limit');
 const perLot=(R+slip)*spec.contractSize+spec.commissionRoundtrip;
 const lots=Math.floor(Math.min(spec.maxLot,budget/perLot)/spec.lotStep+1e-10)*spec.lotStep;
 if(lots+1e-10<spec.minLot)return reject('min_lot');
 return {ok:true,position:{side:c.side,entry,stop,initialStop:stop,initialR:R,target:entry+sign*2*R,lots,contractSize:spec.contractSize,commissionRoundtrip:spec.commissionRoundtrip,openedAt:q.at,lastAt:q.at,breakeven:false,riskBudget:budget}};
}

export function onResearchTick(p,q){
 if(!p||!q||![q.at,q.bid,q.ask].every(Number.isFinite)||q.ask<q.bid||q.bid<=0||q.at<p.lastAt)throw new Error('invalid tick sequence');
 const long=p.side==='long',sign=long?1:-1,quote=long?q.bid:q.ask;
 const close=(reason,price)=>({closed:true,reason,price,at:q.at,pnl:(price-p.entry)*sign*p.lots*p.contractSize-p.commissionRoundtrip*p.lots});
 if(sign*(quote-p.stop)<=0)return close('stop',quote-sign*.05);
 if(sign*(quote-p.target)>=0)return close('target',p.target-sign*.05);
 const fire=!p.breakeven&&sign*(quote-p.entry)>=1.5*p.initialR;
 return {closed:false,position:{...p,lastAt:q.at,breakeven:p.breakeven||fire,stop:fire?p.entry+sign*.05:p.stop}};
}

export function markResearchEquity(balance,positions,q){
 if(!Number.isFinite(balance)||!q||![q.bid,q.ask].every(Number.isFinite)||q.ask<q.bid||q.bid<=0)throw new Error('bad quote');
 return balance+positions.reduce((sum,p)=>{const s=p.side==='long'?1:-1;return sum+((s===1?q.bid:q.ask)-s*.05-p.entry)*s*p.lots*p.contractSize-p.commissionRoundtrip*p.lots;},0);
}

export function promotionReview(e){
 const checks={independent:e?.independent===true&&e?.provenanceVerified===true,tradeCount:Number.isInteger(e?.trades)&&e.trades>=100,folds:Number.isFinite(e?.positiveFoldRatio)&&e.positiveFoldRatio>=.7&&e.positiveFoldRatio<=1,pf:Number.isFinite(e?.profitFactor)&&e.profitFactor>=1.3,bootstrap:Number.isFinite(e?.pfLower95)&&e.pfLower95>1,pValue:Number.isFinite(e?.pValue)&&e.pValue>=0&&e.pValue<.05,drawdown:Number.isFinite(e?.maxDrawdown)&&e.maxDrawdown>=0&&e.maxDrawdown<=.10,costStress:Number.isFinite(e?.doubleCostNet)&&e.doubleCostNet>0};
 return {checks,eligibleForReview:Object.values(checks).every(Boolean),executable:false};
}
