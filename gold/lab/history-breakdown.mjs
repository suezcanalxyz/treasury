const num=x=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x))?Number(x):null;
const ratio=(x,y)=>num(x)!==null&&num(y)>0?Number(x)/Number(y):null;
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
export function strategyBreakdown(leg,trades=[]){
 const n=num(leg.trades),wins=num(leg.wins),gw=num(leg.grossWin),gl=num(leg.grossLoss);
 const complete=n!==null&&trades.length===n&&trades.every(t=>num(t.pnl)!==null);
 const losses=complete?trades.filter(t=>Number(t.pnl)<0).length:null;
 // Without the full ledger, breakeven count is unknown. Never infer it from wins.
 const lossCount=losses??(n!==null&&wins!==null&&gl!==null&&n-wins>0&&gl>0?n-wins:null);
 const byReason={},byRegime={},byHour={};
 const add=(map,key,p)=>{const b=map[key]??={count:0,pnl:0,known:0};b.count++;if(p!==null){b.pnl+=p;b.known++;}};
 for(const t of trades){const pnl=num(t.pnl);add(byReason,t.reason??'unknown',pnl);add(byRegime,t.entryRegime??'unknown',pnl);const a=num(t.openedAt);add(byHour,a===null?'unknown':String(new Date(a).getUTCHours()).padStart(2,'0'),pnl);}
 const duration=trades.flatMap(t=>{const a=num(t.openedAt),b=num(t.closedAt);return a!==null&&b!==null&&b>=a?[(b-a)/1000]:[]});
 const excursion=k=>trades.flatMap(t=>num(t[k])!==null&&num(t.ounces)>0?[Number(t[k])*Number(t.ounces)]:[]);
 return {trades:n,wins,winRate:n>0&&wins!==null?100*wins/n:null,pf:ratio(gw,gl),expectancy:ratio(leg.realized,n),avgWin:ratio(gw,wins),avgLoss:ratio(gl,lossCount),avgLossEstimated:losses===null&&lossCount!==null,maxDD:num(leg.maxDD),sample:{count:trades.length,complete,meanDurationSec:mean(duration),durationCount:duration.length,meanMfeUsd:mean(excursion('mfe')),meanMaeUsd:mean(excursion('mae')),mfeCount:excursion('mfe').length,maeCount:excursion('mae').length,byReason,byRegime,byHour}};
}
