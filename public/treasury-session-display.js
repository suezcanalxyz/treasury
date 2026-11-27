// Only a confirmed active session contributes to operational totals. History is separate.
globalThis.TreasurySessionDisplay=Object.freeze({
 current(arena,classic){
  if(classic?.running===true&&!classic.stoppedAt)return {equity:classic.equity,allocated:classic.capital,rows:classic.groups??[],trades:classic.tradeCount,open:classic.positions?.length??0,lastTick:classic.lastTick,stopRequested:classic.stopRequested};
  return arena&&!arena.stoppedAt?arena:null;
 },
 totals(a){
  if(!a)return {equity:0,allocated:0,pnl:0,pct:0,strategies:0,trades:0,open:0};
  const equity=Number(a.equity),allocated=Number(a.allocated),pnl=equity-allocated;
  return {equity,allocated,pnl,pct:allocated>0?100*pnl/allocated:0,strategies:a.rows?.length??0,trades:a.trades??0,open:a.open??0};
 }
});
