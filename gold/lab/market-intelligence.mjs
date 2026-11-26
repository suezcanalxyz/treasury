// Causal research context. Missing external observations remain unknown, never zero.
const M=60000;
export const MARKET_SOURCES=Object.freeze({
 XAUUSD:{provider:'broker',cadence:'tick',role:'execution'},
 XAGUSD:{provider:'broker',cadence:'M15',role:'metal_confirmation'},
 DXY:{provider:'licensed_intraday_or_broker',cadence:'M15',role:'dollar'},
 US2Y:{provider:'licensed_intraday_or_broker',cadence:'M15',role:'rates'},
 US10Y:{provider:'licensed_intraday_or_broker',cadence:'M15',role:'rates'},
 DTWEXBGS:{provider:'FRED',cadence:'daily',role:'broad_dollar_context'},
 DGS2:{provider:'FRED',cadence:'daily',role:'nominal_yield_context'},
 DGS10:{provider:'FRED',cadence:'daily',role:'nominal_yield_context'},
 DFII10:{provider:'FRED',cadence:'daily',role:'real_yield_context'},
 VIXCLS:{provider:'FRED',cadence:'daily',role:'risk_context'},
 US500_PROXY:{provider:'dukascopy_index_cfd',cadence:'M15',role:'equity_risk_proxy'},
 VOL_PROXY:{provider:'dukascopy_index_cfd',cadence:'M15',role:'volatility_risk_proxy'},
 USTBOND:{provider:'dukascopy_bond_cfd',cadence:'M15',role:'bond_price_proxy_not_yield'},
 GC:{provider:'exchange_licensed',cadence:'M15',role:'futures_basis_volume'},
 CPI:{provider:'BLS',cadence:'release',role:'macro'},
 NFP:{provider:'BLS',cadence:'release',role:'macro'},
 PCE:{provider:'BEA',cadence:'release',role:'macro'},
 FOMC:{provider:'Federal Reserve',cadence:'release',role:'macro'}
});
export function knownObservations(rows,at,maxAge){
 return (rows??[]).filter(r=>r.verified===true&&[r.value,r.observedAt,r.knownAt].every(Number.isFinite)&&r.observedAt<=r.knownAt&&r.knownAt<=at&&at-r.observedAt<=maxAge).sort((a,b)=>a.observedAt-b.observedAt||a.knownAt-b.knownAt);
}
export function alignedChange(rows,at,step=15*M){
 const a=knownObservations(rows,at,3*step),end=Math.floor(at/step)*step;
 const last=a.filter(r=>r.observedAt<=end&&at-r.observedAt<=step+120000).at(-1),prev=last?a.filter(r=>r.observedAt===last.observedAt-step&&r.source===last.source).at(-1):null;
 return last&&prev?{change:last.value-prev.value,relativeChange:prev.value!==0?(last.value-prev.value)/Math.abs(prev.value):null,observedAt:last.observedAt,knownAt:Math.max(last.knownAt,prev.knownAt)}:null;
}
export function marketRegime({fast,higher,at,external={},macro=[]}){
 if(!fast||![fast.atr,fast.baseATR,fast.fast,fast.slow].every(Number.isFinite)||fast.atr<=0||fast.baseATR<=0)return {regime:'unknown',externalCoverage:0};
 const ratio=fast.atr/fast.baseATR,dir=x=>x?.regime==='trend_up'?1:x?.regime==='trend_down'?-1:0;
 const d=dir(fast),h=dir(higher),dollar=alignedChange(external.DXY,at),yield10=alignedChange(external.US10Y,at),silver=alignedChange(external.XAGUSD,at),bond=alignedChange(external.USTBOND,at);
 const recentMacro=knownObservations(macro,at,15*M);
 const regime=ratio>=2||recentMacro.length?'shock':ratio<=.7?'compression':d&&d===h?(d>0?'trend_up':'trend_down'):fast.regime==='range'?'range':ratio>=1.4?'expansion':'mixed';
 const votes=[dollar&&-Math.sign(dollar.change),yield10?-Math.sign(yield10.change):bond&&Math.sign(bond.change),silver&&Math.sign(silver.change)].filter(x=>x!==null);
 return {regime,ratio,direction:d,higherDirection:h,externalCoverage:votes.length,externalDirection:votes.length>=2?Math.sign(votes.reduce((a,b)=>a+b,0)):null,external:{dollar,yield10,silver,bond},macroShock:recentMacro.length>0};
}
// Never promotes an unvalidated strategy; context is a research feature, not a forecast.
export function regimeCompatibility(family,regime){
 if(regime==='unknown'||regime==='shock')return family==='EV'?'event_only':'observe';
 if(['TR','SW'].includes(family))return ['trend_up','trend_down'].includes(regime)?'compatible':'observe';
 if(['MR','FB'].includes(family))return regime==='range'?'compatible':'observe';
 if(family==='BO')return ['compression','expansion','trend_up','trend_down'].includes(regime)?'compatible':'observe';
 return 'requires_setup_evidence';
}

// Context buckets are explanatory covariates, not directional gold forecasts.
export function macroContextFeatures(daily,external,at){
 const real=daily?.UST_REAL10_CHANGE,nominal=daily?.UST_NOM10_CHANGE;
 const valid=r=>r&&r.contextOnly===true&&r.knownAt<=at&&at-r.observedAt<=8*86400000&&Number.isFinite(r.value);
 const rate=valid(real)?real:valid(nominal)?nominal:null;
 const rates=rate?(Math.abs(rate.value)<.025?'flat':rate.value>0?'rising':'falling'):'unknown';
 const equity=alignedChange(external?.US500_PROXY,at),vol=alignedChange(external?.VOL_PROXY,at);
 const e=equity?.relativeChange,v=vol?.relativeChange;
 const risk=Number.isFinite(e)&&Number.isFinite(v)?(e<-.001&&v>.003?'risk_off':e>.001&&v<-.003?'risk_on':'mixed'):'unknown';
 return {rates,rateSource:rate?.series??null,risk,coverage:(rate?1:0)+(risk==='unknown'?0:1)};
}
