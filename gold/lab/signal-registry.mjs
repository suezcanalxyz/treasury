// Shared strategy dispatch contract for paper/replay; no live order path.
// An adapter is registered in code, never loaded from a user's draft.
export function createSignalRegistry(adapters={}) {
 const registry=new Map(Object.entries(adapters));
 for(const [name,adapter] of registry){
  if(!name||typeof adapter!=='function')throw new TypeError('Invalid strategy adapter: '+name);
 }
 const reject=reason=>({eligible:false,reason,executionEnabled:false});
 return Object.freeze({
  engines:()=>Object.freeze([...registry.keys()]),
  evaluate(definition,context) {
   const adapter=registry.get(definition?.engine);
   if(!adapter)return reject('engine_not_registered');
   if(!Number.isFinite(context?.asOf)||!Array.isArray(context?.bars))return reject('missing_market_context');
   if(context.bars.some(b=>!Number.isFinite(b?.closedAt)||b.closedAt>context.asOf))return reject('unclosed_or_future_bar');
   if(context.feedReady!==true)return reject('feed_not_ready');
   const result=adapter(definition,context);
   if(!result||typeof result!=='object'||Array.isArray(result)||typeof result.then==='function')return reject('invalid_adapter_result');
   return {...result,executionEnabled:false};
  }
 });
}
