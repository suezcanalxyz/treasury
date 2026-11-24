// Presentation values derived from the exact paper-engine snapshot, not a second quote.
export function markedPosition(position,equity,capital,realized,lastTick){
 if(!position)return null;
 const pnl=Number(equity)-Number(capital)-Number(realized);
 const entry=Number(position.entry),ounces=Number(position.ounces);
 if(equity==null||capital==null||realized==null||!Number.isFinite(pnl)||!(entry>0)||!(ounces>0)||!['long','short'].includes(position.side))return {...position,pnl:null,mark:null,markedAt:null};
 return {...position,pnl,mark:entry+(position.side==='long'?1:-1)*pnl/ounces,markedAt:Number(lastTick)||null};
}
export function sessionPositions(state,capital,legs=[]){
 const positions=state.positions||(state.position?[state.position]:[]);
 const titles=new Map(legs.map(l=>[l.strategy_id,l.title]));
 return positions.map(p=>{
  let marked=p;
  if(!Number.isFinite(p.pnl)||!Number.isFinite(p.mark)){
   // Legacy snapshots: never mix a later leg tick with an older session total.
   const leg=legs.find(l=>l.strategy_id===p.strategy_id&&l.paper_state?.position!=null&&l.paper_state.position.openedAt===p.openedAt&&l.paper_state.position.side===p.side&&Number(l.paper_state.lastTick)===Number(state.lastTick));
   if(leg)marked=markedPosition(p,leg.paper_state.equity,leg.allocated_usd,leg.paper_state.realized,leg.paper_state.lastTick);
   else if(positions.length===1)marked=markedPosition(p,state.equity,capital,state.realized??0,state.lastTick);
   else marked={...p,pnl:null,mark:null,markedAt:null};
  }
  return {...marked,title:titles.get(p.strategy_id)||p.title||'Strategy'};
 });
}
