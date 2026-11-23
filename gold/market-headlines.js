import Parser from 'rss-parser';
const parser=new Parser({timeout:4000});
const sources=[
 {kind:'markets',name:'Gold & macro',url:'https://news.google.com/rss/search?q='+encodeURIComponent('(gold OR XAUUSD) (Federal Reserve OR inflation OR dollar OR yields OR geopolitics) when:2d')+'&hl=en-US&gl=US&ceid=US:en',host:'news.google.com',maxAgeHours:60},
 {kind:'fed',name:'Federal Reserve',url:'https://www.federalreserve.gov/feeds/press_monetary.xml',host:'www.federalreserve.gov',maxAgeHours:336},
 {kind:'ecb',name:'European Central Bank',url:'https://www.ecb.europa.eu/rss/press.html',host:'www.ecb.europa.eu',maxAgeHours:336},
];
let cache=null;let pending=null;
const TTL_MS=180000;
export function classifyMarketTopic(title){
 const t=String(title||'').toLowerCase();
 if(/(?:fed|fomc|interest rate|yield|treasur|monetary policy|ecb|powell)/.test(t))return 'Rates';
 if(/(?:inflation|cpi|pce|jobs|payroll|employment|gdp)/.test(t))return 'Macro';
 if(/(?:dollar|usd|forex|currency)/.test(t))return 'USD';
 if(/(?:gold|xau|bullion)/.test(t))return 'Gold';
 if(/(?:conflict|war|sanction|geopoliti|oil)/.test(t))return 'Risk';
 return 'Macro';
}
export function normalizeMacroNews(items,source,now=Date.now()){
 const result=[];
 for(const item of items||[]){
  const title=String(item.title||'').trim().slice(0,200);
  const date=Date.parse(item.isoDate||item.pubDate||'');
  if(!title||!Number.isFinite(date)||date>now+60000||now-date>source.maxAgeHours*3600000)continue;
  let link;
  try{link=new URL(item.link);}catch{continue}
  if(link.protocol!=='https:'||link.hostname!==source.host)continue;
  const outlet=source.kind==='markets'?(title.split(' - ').at(-1)||'Google News') : source.name;
  result.push({title,url:link.href,publishedAt:new Date(date).toISOString(),
    source:outlet.slice(0,60),topic:classifyMarketTopic(title),kind:source.kind});
 }
 return result;
}
async function refresh(){
 const current=Date.now();
 const fetched=await Promise.allSettled(sources.map(async source=>{
  const response=await fetch(source.url,{headers:{Accept:'application/rss+xml,application/xml,text/xml'},signal:AbortSignal.timeout(3400),redirect:'follow'});
  if(!response.ok)throw new Error('news_source_unavailable');
  const feed=await parser.parseString(await response.text());
  return normalizeMacroNews(feed.items,source,current);
 }));
 const news=fetched.flatMap(x=>x.status==='fulfilled'?x.value:[]);
 const seen=new Set();
 const unique=news.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))
  .filter(x=>{const k=x.title.toLowerCase();if(seen.has(k))return false;seen.add(k);return true;});
 const market=unique.filter(x=>x.kind==='markets').slice(0,7);
 const official=unique.filter(x=>x.kind!=='markets').slice(0,3);
 const selected=[...market,...official].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,10);
 return {items:selected,updatedAt:new Date().toISOString(),stale:!selected.length,
   sourceStatus:fetched.map((x,i)=>({name:sources[i].name,ok:x.status==='fulfilled'}))};
}
export async function getMacroHeadlines(){
 if(cache&&Date.now()-cache.at<TTL_MS)return cache.value;
 pending??=refresh().then(value=>{if(value.items.length)cache={at:Date.now(),value};return value}).finally(()=>{pending=null;});
 try{const result=await pending;return result.items.length?result:cache?{...cache.value,stale:true}:result;}
 catch{return cache?{...cache.value,stale:true}:{items:[],stale:true,updatedAt:null,sourceStatus:[]};}
}
