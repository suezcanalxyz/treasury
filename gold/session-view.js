import {sessionPositions} from './paper-pnl.js';
export async function loadSession(db,subject){
 const {rows:[row]}=await db.query(`SELECT id,capital_usd,started_at,stopped_at,paper_state,mode,connection_id,stop_requested_at FROM treasury.treasury_demo WHERE author_subject=$1 AND market_source='live_quote' ORDER BY (stopped_at IS NULL) DESC,started_at DESC LIMIT 1`,[subject]);
 if(!row)return null;
 const {rows:legs}=await db.query(`SELECT l.id,l.slot_number,l.active,l.strategy_id,l.revision,s.title,l.allocated_usd,l.paper_state FROM treasury.treasury_demo_leg l JOIN treasury.treasury_strategy_revision s USING(strategy_id,revision) WHERE l.demo_id=$1 ORDER BY l.slot_number`,[row.id]);
 const st=row.paper_state||{},capital=Number(row.capital_usd),equity=Number(st.equity??capital),realized=Number(st.realized??0);
 const titles=new Map(legs.map(l=>[l.strategy_id,l.title]));
 const positions=sessionPositions(st,capital,legs);
 const {rows:ledger}=await db.query(`SELECT t.trade,s.title FROM treasury.paper_trade_ledger t JOIN treasury.treasury_demo d ON d.id=t.demo_id JOIN treasury.treasury_strategy_revision s ON s.strategy_id=t.strategy_id AND s.revision=t.revision WHERE t.demo_id=$1 AND d.author_subject=$2 AND d.market_source='live_quote' ORDER BY t.closed_at DESC LIMIT 1000`,[row.id,subject]);
 const persisted=ledger.filter(x=>x.trade).map(x=>({...x.trade,title:x.title}));
 const trades=persisted.length?persisted:(st.trades||[]).map(t=>({...t,title:titles.get(t.strategy_id)||'Strategy'}));
 const groups=legs.map(l=>{
  const st=l.paper_state||{},allocated=Number(l.allocated_usd),eq=Number(st.equity??allocated),real=Number(st.realized??0);
  return {id:l.id||l.strategy_id+':'+l.revision,slot:l.slot_number,strategyId:l.strategy_id,revision:l.revision,title:l.title,active:Boolean(l.active),capital:Number.isFinite(allocated)?allocated:null,equity:Number.isFinite(eq)?eq:null,realized:real,pnl:Number.isFinite(eq-allocated)?eq-allocated:null,tradeCount:Number(st.tradeCount||0),halted:Boolean(st.halted),warmup:st.warmup||null,experimental:Boolean(st.research),rotating:row.mode==='auto'};
 });
 return {groups,id:row.id,connectionId:row.connection_id,stopRequested:Boolean(row.stop_requested_at),lastTick:Number(st.lastTick||0),running:!row.stopped_at,capital,equity,realized,unrealized:equity-capital-realized,pnl:equity-capital,tradeCount:Number(st.tradeCount||0),positions,trades,startedAt:row.started_at,stoppedAt:row.stopped_at};
}

export async function loadTradeHistory(db,subject,connection){
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(connection||''))return [];
 const {rows}=await db.query(`SELECT t.trade,s.title,d.id AS session_id FROM treasury.paper_trade_ledger t JOIN treasury.treasury_demo d ON d.id=t.demo_id JOIN treasury.treasury_strategy_revision s ON s.strategy_id=t.strategy_id AND s.revision=t.revision WHERE d.author_subject=$1 AND d.connection_id=$2 AND d.market_source='live_quote' AND t.closed_at>=now()-interval '93 days' ORDER BY t.closed_at DESC LIMIT 1000`,[subject,connection]);
 return rows.map(x=>({...x.trade,title:x.title,sessionId:x.session_id}));
}
