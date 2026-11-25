// Opt-in historical research; no session, broker, or network writes.
export const AUDIT_ARMS=Object.freeze(['diagnostic','cost','micro','intrabar','breakout','range','combined']);
export const AUDIT_REGISTER=Object.freeze({
 'TR-01':'global_trend','TR-02':'asia_trend','TR-03':'us_late_trend','TR-04':'mtf_continuation',
 'MR-01':'us_range','MR-02':'asia_range','MR-03':'rsi_exhaustion','MR-04':'exchange_volume_vwap',
 'BO-01':'tokyo_orb','BO-02':'shanghai_orb','BO-03':'london_orb','BO-04':'ny_orb','BO-05':'dubai_orb','BO-06':'compression_retest',
 'FB-01':'global_sweep','FB-02':'asia_low_sweep','FB-03':'us_high_sweep',
 'EV-01':'cpi_pce_evidence','EV-02':'nfp_evidence','EV-03':'fomc_evidence',
 'SC-01':'micro_pullback','SC-02':'local_range_reentry','SC-03':'local_range_sweep',
 'SW-01':'atr_runner','SW-02':'donchian','SW-03':'h4_momentum',
 'IM-01':'usd_yield_alignment','IM-02':'silver_alignment','IM-03':'futures_basis',
 'IB-01':'momentum_diagnostics','IB-02':'pullback_control','IB-03':'rejection_control'
});
export const auditArm=state=>state.mode==='historical_price_only'&&AUDIT_ARMS.includes(state.sessionAuditArm)?state.sessionAuditArm:null;
export const enabled=(arm,feature)=>arm===feature||arm==='combined'&&['cost','micro','breakout','range'].includes(feature);
export function costAllowed(s,cost,target){
 const cap=s.risk?.maxCostFraction;
 return [cost,target,cap].every(Number.isFinite)&&cost>=0&&target>0&&cap>0&&cost<=target*Math.min(cap,.22);
}
const direction=x=>x?.regime==='trend_up'?1:x?.regime==='trend_down'?-1:0;
export function rangeContextAllowed(s,x,h,side){
 if(!['SC-02','SC-03'].includes(s.id)||x.regime!=='range'||!h||![h.fast,h.slow,h.atr].every(Number.isFinite)||h.atr<=0)return false;
 const d=direction(h);
 return !!d&&Math.abs(h.fast-h.slow)/h.atr<=.75&&(side===undefined||side===d);
}
export function compressionRetest(bars,x,hd){
 if(!Array.isArray(bars)||bars.length<7||!Number.isFinite(x.atr)||x.atr<=0)return 0;
 const a=bars.slice(-7),p=a.at(-1),prev=a.at(-2),base=a.slice(0,-2),atr=x.atr;
 if(a.some((b,i)=>![b.t,b.o,b.h,b.l,b.c].every(Number.isFinite)||b.h<Math.max(b.o,b.c,b.l)||b.l>Math.min(b.o,b.c)||i&&b.t-a[i-1].t!==300000))return 0;
 const hi=Math.max(...base.map(b=>b.h)),lo=Math.min(...base.map(b=>b.l));
 if(hi-lo>4*atr)return 0;
 const side=prev.c>hi+.08*atr&&p.l<=hi+.25*atr&&p.c>hi+.05*atr&&p.c>p.o?1:prev.c<lo-.08*atr&&p.h>=lo-.25*atr&&p.c<lo-.05*atr&&p.c<p.o?-1:0;
 if(!side||direction(x)===-side||hd===-side)return 0;
 return side;
}
export function quoteContinuity(quotes,at){
 if(!Array.isArray(quotes)||!Number.isFinite(at)||quotes.some(q=>![q.at,q.mid].every(Number.isFinite)||q.at>at))return false;
 const a=quotes.filter(q=>q.at>=at-181000);
 return a.length>=20&&a[0].at<=at-170000&&a.at(-1).at===at&&a.every((q,i)=>!i||q.at>a[i-1].at&&q.at-a[i-1].at<=12000);
}
export function recordAuditTrade(a,s,p,result,at,net,costs){
 const key=s.id+'@'+s.version+'|'+(p.entryRegime??'unknown');
 const b=a[key]??={n:0,wins:0,losses:0,net:0,grossWin:0,grossLoss:0,sumR:0,rCount:0,durationMs:0,mfeUsd:0,maeUsd:0,commissionUsd:0,modeledSlippageUsd:0,estimatedEntryCostUsd:0,byReason:{},byHour:{}};
 b.n++;b.net+=net;b.durationMs+=Math.max(0,at-p.openedAt);
 if(net>0){b.wins++;b.grossWin+=net;}else if(net<0){b.losses++;b.grossLoss-=net;}
 if(Number.isFinite(p.initialRiskUsd)&&p.initialRiskUsd>0){b.sumR+=net/p.initialRiskUsd;b.rCount++;}
 b.mfeUsd+=(p.mfe??0)*p.ounces;b.maeUsd+=(p.mae??0)*p.ounces;
 b.commissionUsd+=2*costs.commissionPerSide*p.ounces;b.modeledSlippageUsd+=2*costs.slippagePerSide*p.ounces;
 b.estimatedEntryCostUsd+=(p.entryCost??0)*p.ounces;
 const reason=result.reason??'unknown',r=b.byReason[reason]??={n:0,net:0};r.n++;r.net+=net;
 const hour=new Date(p.openedAt).getUTCHours(),h=b.byHour[hour]??={n:0,net:0};h.n++;h.net+=net;
}
export function observeAuditTick(a,gap,equity){
 a.ticks=(a.ticks??0)+1;
 a.maxGapMs=Math.max(a.maxGapMs??0,gap);
 if(gap>12000)a.gaps12=(a.gaps12??0)+1;
 if(gap>30000)a.gaps30=(a.gaps30??0)+1;
 if(gap>120000)a.gaps120=(a.gaps120??0)+1;
 if(Number.isFinite(equity)){a.peak=Math.max(a.peak??equity,equity);if(a.peak>0)a.maxDDPct=Math.max(a.maxDDPct??0,100*(a.peak-equity)/a.peak);}
}
export function observeAuditSignal(a,s,signal,at){
 const k=s.id+'@'+s.version,r=a[k]??={n:0,accepted:0,reasons:{},diagnosticN:0,displacementN:0,displacementSum:0,latencyN:0,latencySumMs:0,byRegime:{},momentumRejects:{}};
 r.n++;if(signal.side)r.accepted++;
 const reason=signal.reason??'unknown';r.reasons[reason]=(r.reasons[reason]??0)+1;
 const regime=signal.regime??signal.diagnostics?.regime??'unknown';r.byRegime[regime]=(r.byRegime[regime]??0)+1;
 const d=signal.diagnostics;if(!d)return;r.diagnosticN++;
 if(Number.isFinite(d.displacementATR)){r.displacementN++;r.displacementSum+=d.displacementATR;}
 if(Number.isFinite(d.barAgeMs)&&d.barAgeMs>=0){r.latencyN++;r.latencySumMs+=d.barAgeMs;}
 if(s.id==='IB-01'&&reason==='intrabar_no_setup'){
  const checks={efficiency:d.efficiency>=.55,amplitude:Math.abs(d.medium)>=Math.max(4*d.noise,3*d.cost),direction:Math.sign(d.fast)===Math.sign(d.medium)&&Math.sign(d.slow)===Math.sign(d.medium),fast:Math.abs(d.fast)>=d.noise};
  for(const [k,pass] of Object.entries(checks))if(!pass)r.momentumRejects[k]=(r.momentumRejects[k]??0)+1;
 }
}
