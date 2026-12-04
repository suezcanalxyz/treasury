// Offline signal parity; no network, credentials or order API.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
function signals(rows,step,from,to){
 const valid=rows.filter(b=>b.t+step<=to).map(b=>({...b})).sort((a,b)=>a.t-b.t);
 for(let i=0;i<valid.length;i++){const {t,o,h,l,c}=valid[i];if(![t,o,h,l,c].every(Number.isFinite)||t%step||l<=0||h<Math.max(o,c,l)||l>Math.min(o,c)||i&&t===valid[i-1].t)throw Error('Invalid or duplicate candle');}
 let e={},gain=0,loss=0,dp=0,dm=0,adx=0;const out=new Map();let gaps=0;
 for(let i=0;i<valid.length;i++){const b=valid[i],p=valid[i-1]??b,d=b.c-p.c,up=b.h-p.h,dn=p.l-b.l;
 if(i&&b.t-p.t!==step)gaps++;
 for(const n of [9,21,75,200])e[n]=i?e[n]+2/(n+1)*(b.c-e[n]):b.c;
 gain=(13*gain+Math.max(d,0))/14;loss=(13*loss+Math.max(-d,0))/14;dp=(13*dp+(up>dn&&up>0?up:0))/14;dm=(13*dm+(dn>up&&dn>0?dn:0))/14;
 adx=(13*adx+(dp+dm?100*Math.abs(dp-dm)/(dp+dm):0))/14;
 const rsi=loss?100-100/(1+gain/loss):gain?100:50;
 if(i<400||b.t+step<from)continue;
 const hi=n=>Math.max(...valid.slice(i-n,i).map(x=>x.h)),lo=n=>Math.min(...valid.slice(i-n,i).map(x=>x.l));
 const w=valid.slice(i-19,i+1).map(x=>x.c),m=w.reduce((x,y)=>x+y,0)/20,bb=m+2*Math.sqrt(w.reduce((s,x)=>s+(x-m)**2,0)/20);
 const short=n=>b.h>hi(n)&&b.c<hi(n)&&b.c<b.o;
 const flags={turboLong:e[9]>e[21]&&b.l<e[9]&&b.c>e[9]&&b.c>b.o&&rsi>55,turboShort:e[9]<e[21]&&b.h>e[9]&&b.c<e[9]&&b.c<b.o&&rsi<45,dailyLong:b.l<lo(5)&&b.c>lo(5)&&b.c>b.o&&b.c>e[200]&&rsi>50,dailyShort:short(5)&&b.c<e[200],monthlyShort:short(10)&&b.c<e[75],quarterlyShort:short(40)&&b.c<e[200],annualShort:b.c>bb&&adx<20};
 out.set(b.t,{c:b.c,flags});
 }
 return {out,gaps,bars:valid.length};
}
export function compare(input){
 const {symbol,interval,from,to,primary,reference}=input,step={'5m':300000,'15m':900000}[interval];
 if(!step||!Number.isFinite(from)||!Number.isFinite(to)||from>=to||!primary?.source||!reference?.source||primary.source===reference.source)throw Error('Invalid interval or source metadata');
 const keys={'XAUUSD:5m':['turboLong','turboShort','dailyLong','dailyShort'],'XAUUSD:15m':['monthlyShort'],'NAS100:5m':['quarterlyShort'],'ETHUSD:5m':['annualShort']}[symbol+':'+interval];
 if(!keys)throw Error('Unsupported research pair');
 const a=signals(primary.candles,step,from,to),b=signals(reference.candles,step,from,to);
 let matched=0,onlyPrimary=0,onlyReference=0,sum=0,max=0;
 const metrics=Object.fromEntries(keys.map(k=>[k,{both:0,primaryOnly:0,referenceOnly:0,neither:0}]));
 const mismatches=[];
 for(const [t,x] of a.out){const y=b.out.get(t);if(!y){onlyPrimary++;continue;}matched++;const bps=Math.abs(x.c-y.c)/y.c*10000;sum+=bps;max=Math.max(max,bps);for(const k of keys){const m=metrics[k];if(x.flags[k]&&y.flags[k])m.both++;else if(x.flags[k])m.primaryOnly++;else if(y.flags[k])m.referenceOnly++;else m.neither++;if(x.flags[k]!==y.flags[k]&&mismatches.length<100)mismatches.push({t,rule:k,primary:x.flags[k],reference:y.flags[k],closeDifferenceBps:bps});}}
 for(const t of b.out.keys())if(!a.out.has(t))onlyReference++;
 if(!matched)throw Error('No common closed bars after 400-bar warmup');
 for(const m of Object.values(metrics)){const n=m.both+m.primaryOnly+m.referenceOnly;m.signalJaccard=n?m.both/n:null;}
 return {schema:1,mode:'research_only',symbol,interval,from,to,sources:[primary.source,reference.source],matched,onlyPrimary,onlyReference,gaps:[a.gaps,b.gaps],meanCloseDifferenceBps:sum/matched,maxCloseDifferenceBps:max,metrics,mismatches,warnings:['Source independence must be verified outside this script','Indicator initialization and prior-bar Donchian assumptions require native engine parity checks','No fills, costs, liquidation or profitability modeled','No live or paper promotion approval']};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){if(!process.argv[2])throw Error('Usage: node vembit-parity.mjs input.json');console.log(JSON.stringify(compare(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2));}
