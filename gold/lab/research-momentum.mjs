// GOLD-001 v0.1: research-only, deterministic, no broker order path.
const MIN=60000, DAY=86400000;
export const GOLD001=Object.freeze({riskPct:.25,maxDailyLossPct:1,maxDrawdownPct:3,
 atrPeriod:14,atrMultiple:1.5,targetR:2,lookback:12,maxSpreadFraction:.1,
 maxTradesDay:3,slippageUsd:.1,commissionUsdPerOz:0,macroPauseMinutes:30,
 maxHoldMinutes:240,maxLots:.01,contractOz:100,minOz:.001,stepOz:.001,
 allowFractional:true,macroFilter:true,calendarVerified:false});
const sessionFormats=['Europe/London','America/New_York'].map(timeZone=>
 new Intl.DateTimeFormat('en-GB',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));
export function sessionOpen(at){
 return sessionFormats.some((f,i)=>{const [h,m]=f.format(new Date(at)).split(':').map(Number);const x=h*60+m;
 return i===0?x>=480&&x<690:x>=480&&x<720;});
}
function ema(prev,x,n){return prev==null?x:prev+(x-prev)*2/(n+1);}
class Bars{
 constructor(minutes){this.ms=minutes*MIN;this.current=null;this.closed=[];this.e20=null;this.e50=null;this.previous20=null;this.atr=null;this.n=0;}
 tick(at,mid){
  const bucket=Math.floor(at/this.ms)*this.ms;
  let closed=false;
  if(this.current&&bucket>this.current.t){
   const b=this.current, prior=this.closed.at(-1);
   // Missing time buckets are not fabricated. A bar after a large intra-session gap
   // still carries its observed OHLC; completeness is checked separately.
   const tr=prior?Math.max(b.high-b.low,Math.abs(b.high-prior.close),Math.abs(b.low-prior.close)):b.high-b.low;
   this.previous20=this.e20;this.e20=ema(this.e20,b.close,20);this.e50=ema(this.e50,b.close,50);
   this.atr=this.atr==null?tr:(13*this.atr+tr)/14;this.n++;
   this.closed.push(b);if(this.closed.length>100)this.closed.shift();
   this.current=null;closed=true;
  }
  if(!this.current)this.current={t:bucket,open:mid,high:mid,low:mid,close:mid,first:at,last:at};
  else{this.current.high=Math.max(this.current.high,mid);this.current.low=Math.min(this.current.low,mid);this.current.close=mid;this.current.last=at;}
  return closed;
 }
}
export function validateGoldConfig(overrides={}){
 const c={...GOLD001,signalMode:'plain',...overrides};
 if(!['plain','confirmed','pullback'].includes(c.signalMode))throw new RangeError('signalMode');
 const range={riskPct:[.01,.5],maxDailyLossPct:[.1,1],maxDrawdownPct:[.5,3],atrMultiple:[1,3],targetR:[1,4],
 lookback:[6,24],maxSpreadFraction:[.01,.2],maxTradesDay:[1,3],slippageUsd:[0,5],commissionUsdPerOz:[0,10],
 macroPauseMinutes:[15,60],maxHoldMinutes:[30,480],maxLots:[.001,1],contractOz:[.001,1000],minOz:[.001,100],stepOz:[.001,100]};
 for(const [k,[lo,hi]] of Object.entries(range))if(typeof c[k]!=='number'||!Number.isFinite(c[k])||c[k]<lo||c[k]>hi)throw new RangeError(k);
 for(const k of ['lookback','maxTradesDay','macroPauseMinutes','maxHoldMinutes'])if(!Number.isInteger(c[k]))throw new RangeError(k);
 for(const k of ['allowFractional','macroFilter','calendarVerified'])if(typeof c[k]!=='boolean')throw new RangeError(k);
 if(c.atrPeriod!==14||c.minOz>c.maxLots*c.contractOz||c.stepOz>c.maxLots*c.contractOz)throw new RangeError('contract/ATR configuration');
 return c;
}
export class GoldResearch {
 constructor({capital=100,config={},events=[],from=0,to=Infinity}={}){
  if(!Number.isFinite(capital)||capital<=0||!Number.isFinite(from)||!(to>from))throw new RangeError('capital or range');
  this.c=validateGoldConfig(config);this.capital=capital;this.realized=0;this.equity=capital;this.peak=capital;this.maxDD=0;
  this.from=from;this.to=to;this.b15=new Bars(15);this.b1=new Bars(60);this.b4=new Bars(240);
  this.events=events.filter(e=>Number.isFinite(e.scheduledAt)&&Number.isFinite(e.knownAt)&&e.impact==='high').sort((a,b)=>a.scheduledAt-b.scheduledAt);
  this.trades=[];this.decisions={};this.last=null;this.position=null;this.day=null;this.dayStart=capital;this.dailyCount=0;this.halted=false;this.dayHalted=false;
 }
 count(reason){this.decisions[reason]=(this.decisions[reason]||0)+1;}
 exit(at,price,reason){
  const p=this.position;const pnl=(price-p.entry)*p.direction*p.ounces-this.c.commissionUsdPerOz*p.ounces*2;
  this.realized+=pnl;this.equity=this.capital+this.realized;
  this.trades.push({...p,exitAt:at,exit:price,pnl,reason});this.position=null;
 }
 tick(q){
  const {at,bid,ask}=q;
  if(![at,bid,ask].every(Number.isFinite)||bid<=0||ask<bid||at<0)throw new RangeError('invalid tick');
  if(this.last&&at<this.last.at)throw new RangeError('unsorted ticks');
  if(at>=this.to)return;
  const mid=(bid+ask)/2, gap=this.last?at-this.last.at:0;
  this.last={at,bid,ask};
  this.b4.tick(at,mid);this.b1.tick(at,mid);const boundary=this.b15.tick(at,mid);
  if(at<this.from)return;
  const c=this.c;
  if(this.position){
   const p=this.position,mark=p.direction===1?bid-c.slippageUsd:ask+c.slippageUsd;
   this.equity=this.capital+this.realized+(mark-p.entry)*p.direction*p.ounces-2*c.commissionUsdPerOz*p.ounces;
  }
  const day=Math.floor(at/DAY);
  if(day!==this.day){this.day=day;this.dayStart=this.equity;this.dailyCount=0;this.dayHalted=false;}
  this.peak=Math.max(this.peak,this.equity);
  const dd=100*(this.peak-this.equity)/this.peak;this.maxDD=Math.max(this.maxDD,dd);
  if(dd>=c.maxDrawdownPct)this.halted=true;
  if(this.equity<=this.dayStart*(1-c.maxDailyLossPct/100))this.dayHalted=true;
  if(this.position){
   const p=this.position,mark=p.direction===1?bid-c.slippageUsd:ask+c.slippageUsd;
   const move=(mark-p.entry)*p.direction;
   const reason=this.halted?'drawdown':this.dayHalted?'daily_loss':move<=-p.stop?'stop':move>=p.stop*c.targetR?'target':
    gap>15*MIN?'data_gap':at-p.entryAt>=c.maxHoldMinutes*MIN?'time_stop':null;
   if(reason)this.exit(at,mark,reason);
   return;
  }
  if(!boundary)return;
  if(this.halted||this.dayHalted||this.dailyCount>=c.maxTradesDay)return this.count('risk_limit');
  if(!sessionOpen(at))return this.count('outside_session');
  if(c.macroFilter&&!c.calendarVerified)return this.count('calendar_unverified');
  if(c.macroFilter&&this.events.some(e=>e.knownAt<=at&&Math.abs(e.scheduledAt-at)<=c.macroPauseMinutes*MIN))return this.count('macro_pause');
  const b=this.b15.closed.at(-1), h1=this.b1.closed.at(-1),h4=this.b4.closed.at(-1);
  if(this.b4.n<50||this.b1.n<50||this.b15.n<Math.max(28,c.lookback+1))return this.count('warmup');
  if(gap>2*MIN||at-(b.t+15*MIN)>MIN||at-(h1.t+60*MIN)>60*MIN||at-(h4.t+240*MIN)>240*MIN)return this.count('stale_bar');
  const prior=this.b15.closed.slice(-c.lookback-1,-1);
  if(prior.some((v,i)=>i&&v.t-prior[i-1].t!==15*MIN)||b.t-prior.at(-1).t!==15*MIN)return this.count('missing_trigger_bars');
  const hi=Math.max(...prior.map(x=>x.high)),lo=Math.min(...prior.map(x=>x.low));
  const trendLong=h4.close>this.b4.e50&&this.b1.e20>this.b1.e50&&this.b1.e20>this.b1.previous20;
  const trendShort=h4.close<this.b4.e50&&this.b1.e20<this.b1.e50&&this.b1.e20<this.b1.previous20;
  let long=trendLong&&b.close>hi,short=trendShort&&b.close<lo;
  const mode=c.signalMode||'plain';
  if(mode==='confirmed'){
   const range=b.high-b.low,buffer=.10*this.b15.atr,strong=Math.abs(this.b1.e20-this.b1.e50)>=.25*this.b1.atr;
   long=long&&strong&&range>0&&b.close>hi+buffer&&b.close>b.open&&(b.close-b.low)/range>=.75;
   short=short&&strong&&range>0&&b.close<lo-buffer&&b.close<b.open&&(b.high-b.close)/range>=.75;
  }else if(mode==='pullback'){
   const p=prior.at(-1),e=this.b15.previous20,buffer=.10*this.b15.atr,strong=Math.abs(this.b1.e20-this.b1.e50)>=.25*this.b1.atr;
   long=trendLong&&strong&&b.low<=e&&b.close>e+buffer&&b.close>p.high&&b.close>b.open;
   short=trendShort&&strong&&b.high>=e&&b.close<e-buffer&&b.close<p.low&&b.close<b.open;
  }
  if(!long&&!short)return this.count('no_breakout');
  const stop=c.atrMultiple*this.b15.atr;
  if(!(stop>0)||(ask-bid)>c.maxSpreadFraction*stop)return this.count('spread');
  const direction=long?1:-1,entry=long?ask+c.slippageUsd:bid-c.slippageUsd;
  const risk=this.equity*c.riskPct/100;
  // No leverage in research sizing. Use executable contract minimum unless explicitly virtual.
  const min=c.allowFractional?c.minOz:Math.max(c.minOz,c.stepOz);
  const qty=Math.floor(Math.min(risk/(stop+2*c.slippageUsd+2*c.commissionUsdPerOz),this.equity/(ask+c.slippageUsd),c.maxLots*c.contractOz)/c.stepOz+1e-9)*c.stepOz;
  if(qty<min)return this.count('min_size');
  this.position={direction,entry,entryAt:at,ounces:qty,stop,signalBar:b.t,virtualFractional:c.allowFractional};this.dailyCount++;this.count(long?'long':'short');
  this.equity=this.capital+this.realized-(ask-bid+2*c.slippageUsd+2*c.commissionUsdPerOz)*qty;
 }
 finish(){
  if(this.position&&this.last){const {at,bid,ask}=this.last;this.exit(at,this.position.direction===1?bid-this.c.slippageUsd:ask+this.c.slippageUsd,'end_of_sample');}
  this.maxDD=Math.max(this.maxDD,100*(this.peak-this.equity)/this.peak);
  const wins=this.trades.filter(t=>t.pnl>0),losses=this.trades.filter(t=>t.pnl<0);
  const gp=wins.reduce((s,t)=>s+t.pnl,0),gl=-losses.reduce((s,t)=>s+t.pnl,0);
  return {strategy:'GOLD-001/v0.1',mode:'research_only',capital:this.capital,equity:this.equity,netPnl:this.realized,returnPct:100*this.realized/this.capital,maxDrawdownPct:this.maxDD,
   trades:this.trades,tradeCount:this.trades.length,winRate:this.trades.length?wins.length/this.trades.length:null,profitFactor:gl?gp/gl:null,decisions:this.decisions,
   config:this.c,validation:'not_validated'};
 }
}
