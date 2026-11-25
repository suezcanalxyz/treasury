import {brokerSeed} from './arena.mjs';
import {validBars} from './strategy-library.mjs';
import {silverEvidence} from './external-evidence.mjs';
export function preparationStatus(history,at,definitions,quoteAt){
 const bars=brokerSeed(history.rows||[],at,history.calendar===true),feed=Number.isFinite(quoteAt)&&quoteAt<=at&&at-quoteAt<=45000;
 const frames=Object.fromEntries([1,5,15,60,240].map(tf=>[tf,{count:bars[tf].length,ready:validBars(bars[tf],tf,at,60,history.calendar===true),last:bars[tf].at(-1)?.t??null}]));
 const silver=history.silver??[],silverReady=!!silverEvidence(bars[15],silver,at);
 const strategies=definitions.map(s=>{const external=['event','intermarket','vwap'].includes(s.signal);let reason=null;
 if(external&&!(s.id==='IM-02'&&s.externalSilver&&silverReady))reason='external';
 else if(s.signal==='intrabar'){/* live quote warmup occurs after starting, never prefill from candles */}
 else if(s.adaptiveEngine==='adaptive_v1'&&['pullback','mtf','bollinger','rsi','failed','compression'].includes(s.signal)&&!frames[s.tf===1?5:s.tf===5?15:s.tf===15?60:240]?.ready)reason='history';
 else if(!frames[s.tf]?.ready||s.signal==='mtf'&&!frames[s.tf===60?240:60]?.ready||s.id==='SC-01'&&s.profile==='paper_v2'&&!frames[5].ready)reason='history';
 return {id:s.id,ready:!reason,reason};});
 return {ready:feed&&!!history.clock&&strategies.some(s=>s.ready),feed,clock:!!history.clock,frames,strategies,silver:{count:silver.length,ready:silverReady},checkedAt:at};
}
