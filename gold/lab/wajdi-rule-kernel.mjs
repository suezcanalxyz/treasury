// Research-only rule kernel. Inputs are causal, confirmed observations, not raw candles.
// No broker integration. Missing evidence fails closed.
export function evaluateWajdi(s) {
 const reject=reason=>({eligible:false,reason});
 if (!['long','short'].includes(s.side)) return reject('bias');
 if (!s.htfBiasConfirmed || !s.poiConfirmed || !s.sweepConfirmed || !s.rejectionConfirmed || !s.chochConfirmed || !s.sameBreakFvg) return reject('structure');
 if (!['London','NewYork'].includes(s.session) || !Number.isInteger(s.tradesToday) || s.tradesToday<0 || s.tradesToday>=2 || s.sessionUsed!==false || s.firstTradeWon!==false) return reject('session');
 if(s.newsBlocked!==false || s.targetAlreadyReached!==false || s.openPosition!==false) return reject('risk/context');
 const {entry,stop,target,equity}=s;
 if (![entry,stop,target,equity].every(Number.isFinite)||equity<=0) return reject('prices');
 const sign=s.side==='long'?1:-1, risk=sign*(entry-stop), reward=sign*(target-entry);
 if(risk<=0 || reward/risk<2) return reject('reward/risk');
 return {eligible:true,side:s.side,entry,stop,target,rr:reward/risk,riskBudget:equity*.01,breakEvenTrigger:entry+sign*2*risk,executionEnabled:false};
}
