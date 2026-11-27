export function tradeMarkers(session,source) {
  if(!session?.id)return [];
  const markers=new Map();
  function add(trade,strategy,stage){
    const long=trade.side===1||trade.side==='long'||trade.side==='buy';
    const short=trade.side===-1||trade.side==='short'||trade.side==='sell';
    const t=Number(stage==='entry'?trade.openedAt:trade.closedAt);
    const price=Number(stage==='entry'?trade.entry:trade.exit);
    if((!long&&!short)||!Number.isSafeInteger(t)||t<=0||!Number.isFinite(price)||price<=0)return;
    const side=(stage==='entry'?long:short)?'buy':'sell';
    const key=JSON.stringify([source,session.id,strategy.id,stage,t,price,trade.openedAt]);
    markers.set(key,{key,source,sessionId:session.id,strategyId:strategy.id,title:strategy.title,stage,side,t,price});
  }
  function addTrades(strategy,positions,trades){
    for(const trade of positions)add(trade,strategy,'entry');
    for(const trade of trades){add(trade,strategy,'entry');add(trade,strategy,'exit');}
  }
  if(source==='arena'){
    for(const row of session.rows||[])addTrades(row,row.position?[row.position]:[],row.recent||[]);
  }else{
    for(const trade of session.positions||[])add(trade,{id:trade.strategyId||trade.strategy_id||'',title:trade.title||'Strategy'},'entry');
    for(const trade of session.trades||[])addTrades({id:trade.strategyId||trade.strategy_id||'',title:trade.title||'Strategy'},[],[trade]);
  }
  return [...markers.values()];
}
