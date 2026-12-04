// Shared strategy dispatch contract for paper/replay; no live order path.
export function createSignalRegistry(adapters={}) {
 const registry=new Map(Object.entries(adapters));
 return Object.freeze({
 evaluate(definition,context) {
  const adapter=registry.get(definition?.engine);
  if(!adapter)return {eligible:false,reason:'engine_not_registered'};
  if(!Number.isFinite(context?.asOf)||!Array.isArray(context?.bars))return {eligible:false,reason:'missing_market_context'};
  if(context.bars.some(b=>!Number.isFinite(b.closedAt)||b.closedAt>context.asOf))return {eligible:false,reason:'unclosed_or_future_bar'};
  if(context.feedReady!==true)return {eligible:false,reason:'feed_not_ready'};
  return {...adapter(definition,context),executionEnabled:false};
 }
 });
}
