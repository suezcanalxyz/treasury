const day=86400000;
const series=[
 {id:'DGS10',label:'US 10-year Treasury yield',unit:'percent',change:'percentage points',url:'https://fred.stlouisfed.org/series/DGS10'},
 {id:'DTWEXBGS',label:'Broad US dollar index',unit:'index',change:'return',url:'https://fred.stlouisfed.org/series/DTWEXBGS'}
];
let cached=null,pending=null;
export function parseMacroCsv(csv,id,from,to){
 const [header,...lines]=csv.replace(/^\uFEFF/,'').split(/\r?\n/);
 if(header!=='observation_date,'+id&&header!=='DATE,'+id)return [];
 return lines.flatMap(line=>{
  const [date,value]=line.split(',');
  const number=Number(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(date)&&date>=from&&date<=to&&value?.trim()&&Number.isFinite(number)
   ? [{date,value:number}] : [];
 }).sort((a,b)=>a.date.localeCompare(b.date));
}
export async function getMacroSeries(){
 const now=Date.now();
 if(cached&&now-cached.at<15*60*1000)return cached.data;
 if(pending)return pending;
 const from=new Date(now-60*day).toISOString().slice(0,10),to=new Date(now-day).toISOString().slice(0,10);
 pending=Promise.all(series.map(async info=>{
  try{
   const query=new URLSearchParams({id:info.id,cosd:from,coed:to});
   const response=await fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?'+query,{signal:AbortSignal.timeout(2500),redirect:'error'});
   if(!response.ok)throw Error('FRED unavailable');
   const rows=parseMacroCsv(await response.text(),info.id,from,to);
   return {...info,rows};
  }catch{return {...info,rows:[]};}
 })).then(data=>{
  if(data.some(s=>s.rows.length))cached={at:now,data};
  return data;
 }).finally(()=>{pending=null;});
 return pending;
}
