import {MARKET_SOURCES} from './market-intelligence.mjs';
const extra=new Set(['T10YIE','DCOILWTICO','SP500','CPI_INDEX','PAYROLLS','UNEMPLOYMENT','UST_NOM2','UST_NOM10','UST_REAL10','UST_NOM2_CHANGE','UST_NOM10_CHANGE','UST_REAL10_CHANGE']);
const intraday=new Set(['DXY','US2Y','US10Y','XAGUSD','GC','USTBOND','US500_PROXY','VOL_PROXY']);
const macro=new Set(['CPI','NFP','PCE','FOMC']);
export function parseObservationBundle(bundle){
 if(bundle?.schema!==1||!Array.isArray(bundle.observations)||bundle.observations.length>500000)throw Error('Invalid observation bundle');
 const rows=[],seen=new Set();
 for(const r of bundle.observations){
  if(!r||!Object.hasOwn(MARKET_SOURCES,r.series)&&!extra.has(r.series)||r.verified!==true||typeof r.source!=='string'||!r.source.trim()||![r.value,r.observedAt,r.knownAt].every(Number.isFinite)||r.observedAt>r.knownAt)throw Error('Invalid observation');
  if(r.series.startsWith('UST_')&&(r.cadence!=='daily'||r.contextOnly!==true||r.source!=='US_TREASURY_XML'))throw Error('Invalid Treasury daily context');
  if(intraday.has(r.series)&&(r.cadence!=='M15'||r.observedAt%900000!==0||r.contextOnly===true||r.source==='FRED'||r.source==='BLS'))throw Error('Invalid intraday evidence');
  if(macro.has(r.series)&&(r.cadence!=='release'||r.contextOnly===true))throw Error('Invalid macro event');
  const key=JSON.stringify([r.series,r.observedAt,r.knownAt,r.source]);
  if(seen.has(key))throw Error('Duplicate observation');seen.add(key);rows.push({...r});
 }
 return rows.sort((a,b)=>a.knownAt-b.knownAt||a.observedAt-b.observedAt);
}
export function observationCursor(rows){
 let index=0,previous=-Infinity;const external={},macroRows=[],daily={};
 return at=>{
  if(at<previous)throw Error('Nonmonotonic observation replay');previous=at;
  while(index<rows.length&&rows[index].knownAt<=at){
   const r=rows[index++];
   if(macro.has(r.series))macroRows.push(r);
   else if(intraday.has(r.series))(external[r.series]??=[]).push(r);
   else {const p=daily[r.series];if(!p||r.observedAt>=p.observedAt)daily[r.series]=r;}
  }
  for(const k of Object.keys(external))external[k]=external[k].filter(r=>at-r.observedAt<=45*60000);
  while(macroRows.length&&at-macroRows[0].observedAt>15*60000)macroRows.shift();
  return {external,macro:macroRows.filter(r=>at-r.observedAt<=15*60000),daily};
 };
}
