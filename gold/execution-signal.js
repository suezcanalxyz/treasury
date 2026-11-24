// Signal-only engine. Broker fills and cash values must come from MT5, never paper fills.
const avg=(xs,n)=>xs.slice(-n).reduce((a,b)=>a+b,0)/n;
export function evaluateExecutionSignal(previous,settings,tick,snapshot,capital,now=Date.now()){
 const state=structuredClone(previous||{});
 const {at,bid,ask}=tick;
 if(!Number.isFinite(at)||now-at>30000||at>now+5000||at<=Number(state.lastTick||0)||!Number.isFinite(bid)||!Number.isFinite(ask)||bid<=0||ask<bid)return {state,intent:null};
 const closes=Array.isArray(state.closes)?state.closes:[];
 const bucket=Math.floor(at/(settings.timeframe*60000)),mid=(bid+ask)/2;
 const newBar=state.bucket!=null&&bucket>state.bucket;
 state.closes=newBar?(bucket===state.bucket+1?[...closes,state.close].slice(-(settings.slowPeriod+1)):[]):closes;
 Object.assign(state,{bucket,close:mid,lastTick:at});
 const realized=Number(snapshot.realized),unrealized=Number(snapshot.unrealized);
 if(!Number.isFinite(realized)||!Number.isFinite(unrealized)||snapshot.reconciled!==true)return {state,intent:null};
 const equity=capital+realized+unrealized;
 state.peak=Math.max(Number(state.peak||capital),equity);
 const drawdown=state.peak>0?100*(state.peak-equity)/state.peak:100;
 if(drawdown>=settings.maxDrawdownPct||equity<=0)state.halted=true;
 const values=state.closes;
 const ready=newBar&&values.length>settings.slowPeriod;
 const up=ready&&avg(values,settings.fastPeriod)>avg(values,settings.slowPeriod);
 const prior=ready&&avg(values.slice(0,-1),settings.fastPeriod)>avg(values.slice(0,-1),settings.slowPeriod);
 const position=snapshot.position;
 if(position){
  if(state.halted||(ready&&up!==prior&&up!==(position.side==='long')))return {state,intent:{action:'close',ticket:position.ticket,reason:state.halted?'drawdown':'reverse'}};
  return {state,intent:null};
 }
 const rules=settings.rules||{},hhmm=new Date(at).toISOString().slice(11,16),start=rules.tradeWindowStart||'00:00',end=rules.tradeWindowEnd||'23:59';
 const inWindow=start<=end?hhmm>=start&&hhmm<=end:hhmm>=start||hhmm<=end;
 const lastExit=Math.max(Number(state.lastExit||0),Number(snapshot.lastExit||0));
 // A macro pause must not silently become a no-op on a real account.
 if(state.halted||Number(settings.macroPauseMinutes)>0||snapshot.externalExposure||!ready||up===prior||!inWindow||(rules.entryCondition||'ma_crossover')!=='ma_crossover'||ask-bid>settings.maxSpreadUsd||(lastExit&&at-lastExit<settings.cooldownMinutes*60000))return {state,intent:null};
 const side=up?'long':'short',entry=up?ask:bid;
 const stop=rules.stopMode==='percent'?entry*Number(rules.stopValue)/100:Number(rules.stopValue??settings.stopUsd);
 const target=rules.targetMode==='percent'?entry*Number(rules.targetValue)/100:Number(rules.targetValue??settings.targetUsd);
 if(!(stop>0&&target>0&&settings.riskPct>0&&settings.riskPct<=5))return {state,intent:null};
 return {state,intent:{action:'open',side,stopDistance:stop,targetDistance:target,riskBudget:Math.max(0,Math.min(capital,equity))*settings.riskPct/100,marginBudget:Math.max(0,Math.min(capital,equity)),maxLots:settings.maxLots,maxSpreadUsd:settings.maxSpreadUsd,maxSlippageUsd:settings.maxSlippageUsd,signalPrice:entry}};
}
