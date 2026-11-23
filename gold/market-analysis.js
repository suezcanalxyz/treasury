import { randomUUID } from 'node:crypto';

// Normalized, provenance-aware market/media event archive.
// Only validated broker ticks are market_quote; images/prompts never become market prices.
export async function appendAnalysis(db, event){
 const allowed=['market_quote','chart_annotation','screenshot','prompt','simulation'];
 if(!allowed.includes(event.kind)||!event.author||!event.strategyId||
    !Number.isInteger(Number(event.revision))||!event.sourceId||!event.sourceAt)
   throw new RangeError('Invalid analysis event');
 const payload=JSON.stringify(event.payload??{});
 const analysis=JSON.stringify(event.analysis??{});
 await db.query(
  `INSERT INTO treasury.treasury_analysis_record
  (id,author_subject,strategy_id,revision,source_kind,source_id,source_at,payload,analysis,status)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10)
  ON CONFLICT(strategy_id,revision,source_kind,source_id) DO NOTHING`,
  [randomUUID(),event.author,event.strategyId,event.revision,event.kind,event.sourceId,
   new Date(event.sourceAt),payload,analysis,event.status||'observed']);
}
export function summarizeMarketQuote({symbol,bid,ask,tickAt}) {
 const spread=Number(ask)-Number(bid);
 if(!Number.isFinite(spread)||spread<0||!Number.isFinite(Number(bid))||
    Number(bid)<=0||!Number.isFinite(new Date(tickAt).getTime()))throw new RangeError('Invalid market quote');
 return {source:'signed_quote_worker',symbol:String(symbol),mid:(Number(ask)+Number(bid))/2,
  bid:Number(bid),ask:Number(ask),spread,tick_at:new Date(tickAt).toISOString()};
}
