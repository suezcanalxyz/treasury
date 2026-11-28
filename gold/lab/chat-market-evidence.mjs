const STEP=15*60*1000;
const WINDOW=48*STEP;
const MIN_PAIRS=12;
const iso=time=>new Date(time).toISOString();
const round=(value,digits=4)=>Number(value.toFixed(digits));

function goldCloses(history,now){
 const rows=(history?.clock?history.rows??[]:[]).filter(row=>row.resolution==='M15');
 return new Map(rows.map(row=>[Date.parse(row.bar_at)+STEP,Number(row.close_price)])
  .filter(([time,price])=>Number.isFinite(time)&&time<=now&&Number.isFinite(price)&&price>0));
}

function pearson(pairs){
 if(pairs.length<MIN_PAIRS)return null;
 const n=pairs.length;
 const xMean=pairs.reduce((sum,row)=>sum+row.x,0)/n;
 const yMean=pairs.reduce((sum,row)=>sum+row.y,0)/n;
 let cross=0,xVariance=0,yVariance=0;
 for(const {x,y} of pairs){
  const a=x-xMean,b=y-yMean;
  cross+=a*b;xVariance+=a*a;yVariance+=b*b;
 }
 return xVariance>0&&yVariance>0?round(Math.max(-1,Math.min(1,cross/Math.sqrt(xVariance*yVariance)))):null;
}

export function marketEvidence(history,now){
 const gold=goldCloses(history,now);
 const silver=new Map((history?.silver??[]).map(row=>[row.t+STEP,row.c])
  .filter(([time,price])=>Number.isFinite(time)&&time<=now&&Number.isFinite(price)&&price>0));
 const times=[...gold.keys()].sort((a,b)=>a-b);
 const latest=times.at(-1);
 const pairs=[];
 for(const time of times){
  if(time<=latest-WINDOW||!gold.has(time-STEP)||!silver.has(time)||!silver.has(time-STEP))continue;
  pairs.push({time,x:gold.get(time)/gold.get(time-STEP)-1,y:silver.get(time)/silver.get(time-STEP)-1});
 }
 return {
  source:'Verified MT5 M15 bid closes',goldLastBar:latest==null?null:{closedAt:iso(latest),price:gold.get(latest)},
  correlation:{symbols:['XAUUSD','XAGUSD'],method:'Pearson on synchronized consecutive 15-minute returns',
   r:pearson(pairs),pairs:pairs.length,minimumPairs:MIN_PAIRS,
   from:pairs.length?iso(pairs[0].time-STEP):null,to:pairs.length?iso(pairs.at(-1).time):null}
 };
}

export function newsEvidence(feed,history,now){
 const gold=goldCloses(history,now);
 const items=(feed.items??[]).slice(0,8).map((item,index)=>{
  const published=Date.parse(item.publishedAt);
  const start=Math.floor(published/STEP)*STEP;
  const end=start+4*STEP;
  const complete=[0,1,2,3,4].every(i=>gold.has(start+i*STEP));
  const priceReaction=complete?{symbol:'XAUUSD',from:iso(start),to:iso(end),bars:4,
   changePct:round(100*(gold.get(end)/gold.get(start)-1))}:null;
  return {id:'N'+(index+1),title:item.title,source:item.source,url:item.url,
   publishedAt:item.publishedAt,topic:item.topic,kind:item.kind,priceReaction};
 });
 return {updatedAt:feed.updatedAt??null,stale:feed.stale===true,sourceStatus:feed.sourceStatus??[],items};
}

const dateInNewYork=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
export function macroEvidence(series,history,now){
 const gold=new Map();
 const today=dateInNewYork.format(now);
 for(const row of history?.clock?history.rows??[]:[]){
  if(row.resolution!=='H1')continue;
  const t=Date.parse(row.bar_at)+3600000,price=Number(row.close_price);
  if(!Number.isFinite(t)||!Number.isFinite(price)||price<=0||t>now)continue;
  const date=dateInNewYork.format(t);
  if(date<today&&(!gold.has(date)||gold.get(date).t<t))gold.set(date,{t,price});
 }
 return series.map(({rows,...info})=>{
  const usable=rows.filter(row=>row.date<today&&gold.has(row.date));
  const pairs=[];
  for(let i=1;i<usable.length;i++){
   const a=usable[i-1],b=usable[i];
   if(Date.parse(b.date)-Date.parse(a.date)>4*86400000||info.change==='return'&&a.value<=0)continue;
   pairs.push({from:a.date,to:b.date,x:gold.get(b.date).price/gold.get(a.date).price-1,
    y:info.change==='return'?b.value/a.value-1:b.value-a.value});
  }
  return {...info,latest:rows.at(-1)??null,correlation:{r:pearson(pairs),pairs:pairs.length,
   minimumPairs:MIN_PAIRS,from:pairs[0]?.from??null,to:pairs.at(-1)?.to??null,
   method:'Pearson on date-matched daily changes; same calendar dates, different fixing times; descriptive only'}};
 });
}
