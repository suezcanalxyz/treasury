import {createSignalRegistry} from './signal-registry.mjs';
import {evaluatePriceOnly} from './strategy-library.mjs';
import {intrabarEntry} from './intrabar.mjs';

// Both historical replay and paper arena call advanceArena; preserve existing
// strategy parameters and sizing. Legacy stateful Gold adapter stays unchanged.
const registry=createSignalRegistry({
 price_only: (d,c)=>evaluatePriceOnly(c.id,c.input,d.strategy),
 intrabar: (d,c)=>intrabarEntry(d.strategy,c.quotes,c.quote,c.costs)
});
export function evaluateArenaSignal({definition:s,id,state,quote:q,costs,externalSignal,intra,higher}){
 const frame=s.tf===1?5:s.tf===5?15:s.tf===15?60:240;
 const frames=[s.tf,higher,5,frame];
 const bars=frames.flatMap(tf=>state.bars[tf].closed.map(b=>({closedAt:b.t+tf*60000})));
 const input={...q,quoteAt:q.at,bars:state.bars[s.tf].closed,context:{costs,higherBars:state.bars[higher].closed,microHigherBars:state.bars[5].closed,adaptiveHigherBars:state.bars[frame].closed,historyCalendar:state.historyPolicy?.calendar===true,intermarket:externalSignal},riskState:{allowed:true}};
 return registry.evaluate({engine:intra?'intrabar':'price_only',strategy:s},{asOf:q.at,bars,feedReady:true,id,input,quotes:state.intrabarQuotes??[],quote:q,costs});
}
