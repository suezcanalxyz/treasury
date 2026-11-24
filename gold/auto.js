// Transparent, deterministic selection for paper-only auto mode.
// No simulated historical performance or AI claims. Eligibility precedes scoring.
const minutesUTC = t => new Date(t).toISOString().slice(11,16);
function inWindow(time,start='00:00',end='23:59'){
  return start<=end?(time>=start&&time<=end):(time>=start||time<=end);
}
export function selectAutoStrategy(strategies, market, now=Date.now()) {
  const {ticks=[], bid,ask, tickAt}=market||{};
  const current=Number(tickAt);
  const spread=Number(ask)-Number(bid);
  if (!Number.isFinite(current)||Math.abs(now-current)>60_000
      || !Number.isFinite(spread)||spread<0) return {strategy:null,reason:'Waiting for a current XAU/USD market feed',candidates:[]};
  const usable=ticks.filter(x=>Number.isFinite(x.mid)&&Number.isFinite(x.at)&&x.at<=now).slice(-60);
  if(usable.length<10) return {strategy:null,reason:'Waiting for at least 10 real market observations',candidates:[]};
  const changes=usable.slice(1).map((v,i)=>Math.abs(v.mid-usable[i].mid));
  const volatility=changes.reduce((a,b)=>a+b,0)/changes.length;
  const clock=minutesUTC(now);
  const candidates=[];
  for(const s of strategies||[]){
    const cfg=s.settings||{},rules=cfg.rules||{};
    if(cfg.engine==='gold-research-v1'||rules.entryCondition==='observe_only') continue;
    if(!inWindow(clock,rules.tradeWindowStart,rules.tradeWindowEnd)) continue;
    if(spread>Number(cfg.maxSpreadUsd??0)) continue;
    if(!Number.isFinite(Number(cfg.riskPct))||Number(cfg.riskPct)<=0||Number(cfg.riskPct)>5) continue;
    const stop=rules.stopMode==='percent' ? Number(ask)*Number(rules.stopValue)/100 : Number(rules.stopValue??cfg.stopUsd);
    if(!Number.isFinite(stop)||stop<=spread) continue;
    // Baseline risk-adjusted market suitability. No fictitious trade results.
    const movementFit=Math.min(1,Math.max(0,volatility/stop));
    const spreadPenalty=Math.min(1,spread/Math.max(stop,0.0001));
    const riskPenalty=Number(cfg.riskPct)/5;
    const marketScore=Math.max(0,Math.min(100,80-35*spreadPenalty-15*riskPenalty+15*movementFit));
    const score=Math.round(Number.isFinite(s.performanceScore)?(.65*s.performanceScore+.35*marketScore):marketScore);
    candidates.push({strategy:s,score,reason:`UTC window eligible; spread ${spread.toFixed(2)} ≤ ${cfg.maxSpreadUsd}; volatility ${volatility.toFixed(3)}; risk ${cfg.riskPct}%`});
  }
  candidates.sort((a,b)=>b.score-a.score||String(a.strategy.strategy_id).localeCompare(String(b.strategy.strategy_id)));
  if(!candidates.length)return {strategy:null,reason:'No saved strategy currently meets market, time and risk constraints',candidates:[]};
  return {strategy:candidates[0].strategy,reason:candidates[0].reason,score:candidates[0].score,candidates};
}
export function resetForSwitch(previous,capital,previousStrategyId){
  if(previous?.position)throw new Error('Cannot rotate strategies with an open paper position');
  return {
    realized:Number(previous?.realized||0),
    peak:Number(previous?.peak||capital),
    tradeCount:Number(previous?.tradeCount||0),
    trades:Array.isArray(previous?.trades)?previous.trades.map(t=>({...t,strategy_id:t.strategy_id||previousStrategyId})):[],
    selectionHistory:Array.isArray(previous?.selectionHistory)?previous.selectionHistory:[],
    // Clear indicator candles when moving between different parameters.
    closes:[],
    halted: Boolean(previous?.halted),
    lastTick:Number(previous?.lastTick||0),
    lastExit:Number(previous?.lastExit||0),
  };
}

// Only completed, owner-scoped paper evidence is eligible for the production Auto pool.
// Market suitability is still evaluated separately. A fixture is a technical test only.
export async function loadAutoPool(db,subject,keys){
 if(!keys.length)return [];
 const {rows}=await db.query(`SELECT s.strategy_id,s.revision,s.title,s.settings,
   COUNT(t.trade_key)::int AS closed_trades,
   COALESCE(SUM((t.trade->>'pnl')::numeric),0)::float8 AS net_pnl,
   COALESCE(SUM(GREATEST((t.trade->>'pnl')::numeric,0)),0)::float8 AS gross_profit,
   COALESCE(SUM(GREATEST(-(t.trade->>'pnl')::numeric,0)),0)::float8 AS gross_loss
 FROM treasury.treasury_strategy_revision s
 JOIN treasury.strategy_paper_approval a ON a.strategy_id=s.strategy_id AND a.revision=s.revision AND a.author_subject=s.author_subject AND a.evidence='completed_paper'
 JOIN treasury.paper_trade_ledger t ON t.strategy_id=s.strategy_id AND t.revision=s.revision
 JOIN treasury.treasury_demo d ON d.id=t.demo_id AND d.author_subject=s.author_subject AND d.stopped_at IS NOT NULL AND d.market_source='live_quote'
 WHERE s.author_subject=$1 AND s.strategy_id::text||':'||s.revision::text=ANY($2::text[]) AND COALESCE(s.settings->>'engine','')<>'gold-research-v1'
 GROUP BY s.strategy_id,s.revision,s.title,s.settings
 HAVING COUNT(t.trade_key)>=10 AND SUM((t.trade->>'pnl')::numeric)>0
 AND SUM(GREATEST((t.trade->>'pnl')::numeric,0))>=1.2*SUM(GREATEST(-(t.trade->>'pnl')::numeric,0))`,[subject,keys]);
 return rows.map(r=>({...r,performanceScore:Math.min(100,50+20*Math.log(Math.max(1.2,r.gross_loss>0?r.gross_profit/r.gross_loss:5))+Math.min(10,r.closed_trades/10))}));
}
