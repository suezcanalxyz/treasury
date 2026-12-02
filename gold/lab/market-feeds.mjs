// Public daily macro context; not an executable intraday feed.
// Store first receipt and vintage; never backdate knownAt to observation date.
export const FRED_SERIES=Object.freeze(['DTWEXBGS','DGS2','DGS10','DFII10','VIXCLS','T10YIE','DCOILWTICO','SP500']);
export async function fetchFredDaily({apiKey,asOf=Date.now(),days=90,fetcher=fetch}={}){
 if(!apiKey) return {status:'not_configured',observations:[],errors:[]};
 if(!Number.isFinite(asOf)||!Number.isInteger(days)||days<1||days>3650)throw Error('invalid request');
 const date=t=>new Date(t).toISOString().slice(0,10),end=date(asOf),start=date(asOf-days*86400000),observations=[],errors=[];
 for(const series of FRED_SERIES){
  const u=new URL('https://api.stlouisfed.org/fred/series/observations');
  for(const [k,v] of Object.entries({series_id:series,api_key:apiKey,file_type:'json',observation_start:start,observation_end:end,realtime_start:end,realtime_end:end}))u.searchParams.set(k,v);
  try{
   const res=await fetcher(u,{signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('HTTP '+res.status);
   const body=await res.json();if(!Array.isArray(body.observations))throw Error('invalid response');
   const knownAt=Date.now();
   for(const x of body.observations){const value=Number(x.value),observedAt=Date.parse(x.date+'T00:00:00Z');if(x.value==='.'||x.value===''||!Number.isFinite(value)||!Number.isFinite(observedAt)||observedAt>asOf)continue;
    observations.push({series,value,observedAt,knownAt,vintage:end,cadence:'daily',source:'FRED',verified:true,contextOnly:true});
   }
  }catch{errors.push({series,reason:'fetch_or_schema_error'});}
 }
 return {status:errors.length===FRED_SERIES.length?'unavailable':errors.length?'partial':'ok',observations,errors};
}

// BLS public V1 monthly series; historical revisions are context, not event surprises.
export const BLS_SERIES=Object.freeze({CUSR0000SA0:'CPI_INDEX',CES0000000001:'PAYROLLS',LNS14000000:'UNEMPLOYMENT'});
export async function fetchBlsMonthly({fetcher=fetch}={}){
 const observations=[],errors=[];
 for(const [id,series] of Object.entries(BLS_SERIES)){
  try{
   const res=await fetcher(new URL('https://api.bls.gov/publicAPI/v1/timeseries/data/'+id),{signal:AbortSignal.timeout(15000)});
   if(!res.ok)throw Error('HTTP '+res.status);
   const b=await res.json();if(b.status!=='REQUEST_SUCCEEDED'||!Array.isArray(b.Results?.series?.[0]?.data))throw Error('invalid response');
   const knownAt=Date.now();
   for(const row of b.Results.series[0].data){
    if(!/^M(0[1-9]|1[0-2])$/.test(row.period)||!/^\d{4}$/.test(row.year)||String(row.value).trim()==='')continue;
    const value=Number(row.value),observedAt=Date.UTC(Number(row.year),Number(row.period.slice(1))-1,1);
    if(!Number.isFinite(value)||observedAt>knownAt)continue;
    observations.push({series,value,observedAt,knownAt,cadence:'monthly',source:'BLS',verified:true,contextOnly:true});
   }
  }catch{errors.push({series,reason:'fetch_or_schema_error'});}
 }
 return {status:errors.length===3?'unavailable':errors.length?'partial':'ok',observations,errors};
}
