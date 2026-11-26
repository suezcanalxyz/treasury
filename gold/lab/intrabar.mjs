// Independent causal sampled-quote research. Never submit orders.
export const INTRABAR_STRATEGIES=Object.freeze([
  {
    "id": "IB-01",
    "version": 1,
    "family": "IB",
    "title": "Intrabar momentum",
    "tf": 1,
    "desk": "GLOBAL",
    "signal": "intrabar",
    "params": {
      "setup": "momentum",
      "sampleMs": 1000,
      "decisionMs": 5000,
      "windowMs": 180000,
      "maxGapMs": 12000,
      "cooldownMs": 30000,
      "minObservations": 20,
      "fastMs": 15000,
      "mediumMs": 60000,
      "slowMs": 180000,
      "minEfficiency": 0.55,
      "maxSpreadFraction": 0.35,
      "minStopUsd": 0.5,
      "stopNoiseMultiple": 3,
      "minTargetR": 1.6,
      "maxCostFraction": 0.2
    },
    "risk": {
      "riskPct": 0.1,
      "stopATR": 1,
      "targetR": 1.6,
      "holdMin": 5,
      "maxCostFraction": 0.2
    },
    "status": "experimental_paper_only",
    "autoEligible": false,
    "liveEligible": false
  },
  {
    "id": "IB-02",
    "version": 1,
    "family": "IB",
    "title": "Intrabar pullback",
    "tf": 1,
    "desk": "GLOBAL",
    "signal": "intrabar",
    "params": {
      "setup": "pullback",
      "sampleMs": 1000,
      "decisionMs": 5000,
      "windowMs": 180000,
      "maxGapMs": 12000,
      "cooldownMs": 30000,
      "minObservations": 20,
      "fastMs": 15000,
      "mediumMs": 60000,
      "slowMs": 180000,
      "minEfficiency": 0.55,
      "maxSpreadFraction": 0.35,
      "minStopUsd": 0.5,
      "stopNoiseMultiple": 3,
      "minTargetR": 1.6,
      "maxCostFraction": 0.2
    },
    "risk": {
      "riskPct": 0.1,
      "stopATR": 1,
      "targetR": 1.6,
      "holdMin": 5,
      "maxCostFraction": 0.2
    },
    "status": "experimental_paper_only",
    "autoEligible": false,
    "liveEligible": false
  },
  {
    "id": "IB-03",
    "version": 1,
    "family": "IB",
    "title": "Intrabar range rejection",
    "tf": 1,
    "desk": "GLOBAL",
    "signal": "intrabar",
    "params": {
      "setup": "rejection",
      "sampleMs": 1000,
      "decisionMs": 5000,
      "windowMs": 180000,
      "maxGapMs": 12000,
      "cooldownMs": 30000,
      "minObservations": 20,
      "fastMs": 15000,
      "mediumMs": 60000,
      "slowMs": 180000,
      "minEfficiency": 0.55,
      "maxSpreadFraction": 0.35,
      "minStopUsd": 0.5,
      "stopNoiseMultiple": 3,
      "minTargetR": 1.6,
      "maxCostFraction": 0.2
    },
    "risk": {
      "riskPct": 0.1,
      "stopATR": 1,
      "targetR": 1.6,
      "holdMin": 5,
      "maxCostFraction": 0.2
    },
    "status": "experimental_paper_only",
    "autoEligible": false,
    "liveEligible": false
  }
].map(s=>Object.freeze({...s,params:Object.freeze(s.params),risk:Object.freeze(s.risk)})));
const valid=q=>[q.at,q.bid,q.ask].every(Number.isFinite)&&q.bid>0&&q.ask>=q.bid;
export function ingestIntrabar(state,q){
 if(!valid(q))return;
 const a=state.intrabarQuotes??=[],last=a.at(-1);
 if(last&&q.at<=last.at)return;
 if(last&&q.at-last.at>12000)a.length=0;
 const sample={at:q.at,mid:(q.bid+q.ask)/2};
 if(a.length&&Math.floor(a.at(-1).at/1000)===Math.floor(q.at/1000))a[a.length-1]=sample;else a.push(sample);
 while(a.length&&a[0].at<q.at-181000)a.shift();
}
export function intrabarEntry(s,quotes,q,costs){
 const p=s.params,no=(reason,diagnostics={})=>({side:0,reason,diagnostics});
 if(!valid(q)||![costs.slippagePerSide,costs.commissionPerSide].every(x=>Number.isFinite(x)&&x>=0))return no('intrabar_invalid_quote');
 const a=quotes.filter(x=>x.at<=q.at&&x.at>=q.at-p.windowMs-1000);
 if(a.length<p.minObservations||a[0].at>q.at-p.windowMs+10000||a.some((x,i)=>i&&x.at-a[i-1].at>p.maxGapMs))return no('intrabar_warmup');
 const now=a.at(-1).mid,atAge=ms=>a.find(x=>x.at>=q.at-ms)?.mid;
 const fast=now-atAge(p.fastMs),medium=now-atAge(p.mediumMs),slow=now-atAge(p.slowMs);
 const path=a.slice(1).reduce((n,x,i)=>n+Math.abs(x.mid-a[i].mid),0);
 const efficiency=path?Math.abs(slow)/path:0;
 const steps=a.slice(1).map((x,i)=>Math.abs(x.mid-a[i].mid)).sort((x,y)=>x-y);
 const noise=Math.max(.05,steps[Math.floor(steps.length*.75)]??0);
 const prev=a.filter(x=>x.at<q.at-p.fastMs),recent=a.filter(x=>x.at>=q.at-p.fastMs),hi=Math.max(...prev.map(x=>x.mid)),lo=Math.min(...prev.map(x=>x.mid)),rhi=Math.max(...recent.map(x=>x.mid)),rlo=Math.min(...recent.map(x=>x.mid));
 const cost=q.ask-q.bid+2*(costs.slippagePerSide+costs.commissionPerSide),d={fast,medium,slow,efficiency,noise,cost,spread:q.ask-q.bid};
 if(![fast,medium,slow,hi,lo,rhi,rlo,cost].every(Number.isFinite))return no('intrabar_warmup',d);
 let side=0,level=now,setup=p.setup;
 if(setup==='momentum'&&efficiency>=p.minEfficiency&&Math.abs(medium)>=Math.max(4*noise,3*cost)&&Math.sign(fast)===Math.sign(medium)&&Math.sign(slow)===Math.sign(medium)&&Math.abs(fast)>=noise){side=Math.sign(medium);level=side===1?rlo:rhi;}
 if(setup==='pullback'&&Math.abs(slow)>=Math.max(6*noise,4*cost)&&Math.sign(medium)===Math.sign(slow)&&Math.sign(fast)===Math.sign(slow)&&Math.abs(fast)>=noise&&Math.abs(medium)<Math.abs(slow)){const k=Math.sign(slow);if(k===1&&rlo<atAge(p.mediumMs)||k===-1&&rhi>atAge(p.mediumMs)){side=k;level=k===1?rlo:rhi;}}
 if(setup==='rejection'&&efficiency<.35&&hi-lo>=Math.max(8*noise,6*cost)){if(rlo<lo&&now>lo+noise&&fast>noise){side=1;level=rlo;}else if(rhi>hi&&now<hi-noise&&fast< -noise){side=-1;level=rhi;}}
 if(!side)return no('intrabar_no_setup',d);
 const r=s.refinement;
 if(r){
  if(a.some((x,i)=>!Number.isFinite(x.mid)||!Number.isFinite(x.at)||(i>0&&x.at<=a[i-1].at))||q.at-a.at(-1).at>p.sampleMs)return no('v5_intrabar_stale',d);
  if(r.persistence){const previousFast=atAge(p.fastMs)-atAge(2*p.fastMs);if(side*previousFast<noise||side*fast<.5*side*previousFast)return no('v5_intrabar_persistence',d);}
  if(r.pullDepth){const depth=side===1?hi-rlo:rhi-lo;if(depth<2*noise||depth>.65*Math.abs(slow)||side*fast<noise)return no('v5_intrabar_pull_depth',d);}
  if(r.reclaim){const boundary=side===1?lo:hi;if(side*(now-boundary)<2*noise||side*(now-boundary)>.35*(hi-lo))return no('v5_intrabar_reclaim',d);}
 }
 const stop=Math.max(p.minStopUsd,p.stopNoiseMultiple*noise,side*(now-level)+noise),target=stop*s.risk.targetR;
 if(q.ask-q.bid>p.maxSpreadFraction*stop||cost>target*Math.min(p.maxCostFraction,r?.cost??p.maxCostFraction))return no('intrabar_cost_gate',{...d,stop,target});
 if(setup==='rejection'&&target>Math.abs((side===1?hi:lo)-now))return no('intrabar_range_target',d);
 return {side,reason:'research_signal',setup:'intrabar_'+setup,regime:setup==='rejection'?'range':side===1?'trend_up':'trend_down',stopUsdPerOz:stop,targetUsdPerOz:target,estimatedCostUsdPerOz:cost,risk:s.risk,signalAt:q.at,diagnostics:{...d,stop,target}};
}
