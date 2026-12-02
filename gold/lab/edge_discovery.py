"""Research-only hypothesis scanner. Actual bid/ask, fixed-horizon executable labels.
Predeclared hypotheses; training-only selection; untouched later segment within each run.
Previously inspected archives are exploratory, NOT independent prospective evidence.
No orders, capital allocation, or automatic strategy promotion.
"""
import argparse, bisect, csv, datetime as dt, gzip, hashlib, json, math, pathlib, statistics, collections
MIN=60000
DAY=86400000
HORIZONS=(5,15,30,60)
THRESHOLDS=(.5,1.,2.)
COSTS=((.10,.05),(.25,.10))
def timestamp(s):
    return int(dt.datetime.fromisoformat(s.replace("Z","+00:00")).replace(tzinfo=dt.timezone.utc).timestamp()*1000)
def load_quotes(manifest):
    path=pathlib.Path(manifest);raw=path.read_bytes();m=json.loads(raw)
    if m.get("schema")!=2 or m.get("symbol")!="XAUUSD" or m.get("source")!="dukascopy_third_party_archive":raise ValueError("manifest")
    q={};last=-1
    for f in m["files"]:
        name=f["path"]
        if pathlib.Path(name).name!=name or f.get("status")!="ok":raise ValueError("archive path/status")
        p=path.parent/name
        with p.open("rb") as source:
            if hashlib.file_digest(source,"sha256").hexdigest()!=f["sha256"]:raise ValueError("archive checksum")
        count=0
        with gzip.open(p,"rt",newline="") as stream:
            r=csv.reader(stream)
            if next(r)!=["timestamp","ask","bid","ask_volume","bid_volume"]:raise ValueError("header")
            for t,ask,bid,_,_ in r:
                at=timestamp(t);bid,ask=float(bid),float(ask);count+=1
                if at<last or not 0<bid<=ask or not math.isfinite(ask):raise ValueError("tick")
                last=at;minute=at//MIN
                if at%MIN<=5000 and minute not in q:q[minute]=(at,bid,ask)
        if count!=f["rows"]:raise ValueError("row count")
    return q,hashlib.sha256(raw).hexdigest()
def mid(q):return (q[1]+q[2])/2
def label(q0,q1,side,cost):
    slip,fee=cost
    entry=q0[2]+slip if side==1 else q0[1]-slip
    exit=q1[1]-slip if side==1 else q1[2]+slip
    return side*(exit-entry)-2*fee
class Context:
    def __init__(self,path=None):
        self.rows=[];self.i=0;self.cache={};self.sha=None
        if path:
            raw=pathlib.Path(path).read_bytes();self.sha=hashlib.sha256(raw).hexdigest();b=json.loads(raw)
            if b.get("schema")!=1:raise ValueError("context schema")
            self.rows=sorted(b["observations"],key=lambda r:r["knownAt"])
            for r in self.rows:
                if r.get("verified") is not True or r["knownAt"]<r["observedAt"] or not math.isfinite(r["value"]):raise ValueError("context observation")
    def features(self,at):
        while self.i<len(self.rows) and self.rows[self.i]["knownAt"]<=at:
            r=self.rows[self.i];self.i+=1
            self.cache.setdefault(r["series"],{})[r["observedAt"]]=r
        out={}
        for s in ("DXY","XAGUSD","USTBOND","US500_PROXY","VOL_PROXY"):
            a=self.cache.get(s,{})
            end=(at//900000)*900000
            last=next((a[t] for t in (end,end-900000) if t in a),None)
            if not last or at-last["observedAt"]>1020000:continue
            for lag in (15,30,60):
                prev=a.get(last["observedAt"]-lag*MIN)
                if not prev or prev["source"]!=last["source"] or prev["value"]<=0:continue
                # Basis points, scaled by predeclared broad magnitude.
                out[s+"_"+str(lag)]=10000*(last["value"]/prev["value"]-1)/(10 if s=="VOL_PROXY" else 2 if s in ("DXY","USTBOND") else 5)
        for s in ("UST_NOM2_CHANGE","UST_NOM10_CHANGE","UST_REAL10_CHANGE"):
            a=self.cache.get(s,{})
            if a:
                r=a[max(a)]
                if at-r["observedAt"]<=8*DAY and r.get("contextOnly") is True:out[s]=r["value"]/.025
        return out
def rows_for(q,start,end,context):
    # Exact minute continuity for features and labels; missing future observations are censored and counted.
    keys=sorted(q);prev=None;run=0;runs={}
    for k in keys:
        run=run+1 if prev is not None and k==prev+1 else 1;runs[k]=run;prev=k
    out=[]
    for k in keys:
        if k%5 or not start<=k*MIN<end or runs[k]<61:continue
        p=q[k];at=p[0];past=[mid(q[i]) for i in range(k-60,k+1)]
        moves=[b-a for a,b in zip(past,past[1:])]
        scale=max(.05,statistics.median(abs(v) for v in moves)*1.4826)
        f={}
        for h in (5,15,30,60):
            f["momentum_"+str(h)]=(past[-1]-past[-1-h])/(scale*math.sqrt(h))
        hi,lo=max(past[-16:-1]),min(past[-16:-1]);width=max(scale,hi-lo)
        f["range_location"]=(past[-1]-(hi+lo)/2)/width*2
        f["breakout_distance"]=(max(0,past[-1]-hi)-max(0,lo-past[-1]))/scale
        f["failed_breakout"]=(1 if max(past[-6:])>max(past[-31:-6]) and past[-1]<max(past[-31:-6]) else -1 if min(past[-6:])<min(past[-31:-6]) and past[-1]>min(past[-31:-6]) else 0)
        short=statistics.mean(abs(v) for v in moves[-5:]);long=statistics.mean(abs(v) for v in moves[:-5])
        f["volatility_change"]=(short/max(.05,long)-1)*2
        f["path_efficiency"]=(past[-1]-past[-16])/max(scale,sum(abs(v) for v in moves[-15:]))*2
        f["spread_pressure"]=(p[2]-p[1])/scale
        f["reversal_disagreement"]=f["momentum_5"]-f["momentum_30"]
        f.update(context.features(at))
        # Contrarian and confirmation interactions are tested in both directions.
        if "DXY_15" in f:f["gold_dollar_disagreement"]=f["momentum_15"]+f["DXY_15"]
        if "XAGUSD_15" in f:f["gold_silver_disagreement"]=f["momentum_15"]-f["XAGUSD_15"]
        if "DXY_15" in f and "XAGUSD_15" in f:f["metal_fx_alignment"]=(f["XAGUSD_15"]-f["DXY_15"])/2
        if "US500_PROXY_15" in f and "VOL_PROXY_15" in f:f["risk_disagreement"]=f["US500_PROXY_15"]-f["VOL_PROXY_15"]
        labels={}
        for h in HORIZONS:
            # Never cross the phase boundary. No interpolated exits.
            if (k+h)*MIN<end and k+h in q and runs[k+h]>=h+1:
                labels[h]=tuple(tuple(label(p,q[k+h],side,cost) for cost in COSTS) for side in (1,-1))
        hour=at//3600000%24
        session="asia" if hour<7 else "europe" if hour<13 else "us" if hour<21 else "late"
        out.append((k,session,f,labels))
    return out
def evaluate(rows,rule):
    feature,threshold,sign,side,h,session=rule
    trades=[];next_free=-1;censored=0;signals=0
    for k,s,f,labels in rows:
        if k<next_free or session!="all" and s!=session:continue
        x=f.get(feature)
        if x is None or sign*x<threshold:continue
        signals+=1;next_free=k+h
        if h not in labels:censored+=1;continue
        normal,stress=labels[h][0 if side==1 else 1];trades.append((k//1440,normal,stress))
    n=len(trades);net=sum(x[1] for x in trades);stress=sum(x[2] for x in trades);gross=sum(max(0,x[1]) for x in trades);loss=sum(max(0,-x[1]) for x in trades)
    byday=collections.defaultdict(float)
    for d,_,v in trades:byday[d]+=v
    days=len(byday);v=list(byday.values());t=statistics.mean(v)/(statistics.stdev(v)/math.sqrt(days)) if days>1 and statistics.stdev(v)>0 else 0.
    return dict(n=n,signals=signals,censored=censored,days=days,net=net,stress=stress,mean=net/n if n else None,stressMean=stress/n if n else None,pf=gross/loss if loss else None,stressDayScore=t,positiveDays=sum(x>0 for x in v))
def eligible(s):
    return s["n"]>=60 and s["days"]>=15 and s["net"]>0 and s["stress"]>0 and (s["pf"] or 0)>=1.2 and s["stressDayScore"]>=2.5 and s["censored"]<=.05*max(1,s["signals"])
def run(train,later):
    features=sorted({k for _,_,f,_ in train for k in f})
    # No adaptive thresholds, no later-window selection. Session interactions restricted in advance.
    rules=[(f,t,sign,side,h,session) for f in features for t in THRESHOLDS for sign in (1,-1) for side in (1,-1) for h in HORIZONS for session in ("all","asia","europe","us")]
    ranked=[];diagnostics={}
    for rule in rules:
        s=evaluate(train,rule)
        f=rule[0];d=diagnostics.setdefault(f,{"tested":0,"eligible":0,"bestTrainingStressMean":None})
        d["tested"]+=1
        if eligible(s):ranked.append((rule,s));d["eligible"]+=1
        if s["n"]>=60 and s["stressMean"] is not None and (d["bestTrainingStressMean"] is None or s["stressMean"]>d["bestTrainingStressMean"]):d["bestTrainingStressMean"]=s["stressMean"]
    ranked.sort(key=lambda x:(-x[1]["stressDayScore"],-x[1]["stressMean"],x[0]))
    chosen=[];used=set()
    for rule,s in ranked:
        # Prevent near-identical thresholds/directions from occupying the shortlist.
        family=(rule[0],rule[3],rule[4])
        if family in used:continue
        used.add(family);chosen.append((rule,s))
        if len(chosen)==12:break
    candidates=[dict(rule=dict(zip(("feature","threshold","sign","side","horizon","session"),r)),training=s,later=evaluate(later,r)) for r,s in chosen]
    for c in candidates:
        z=c["later"];c["laterScreenPassed"]=z["n"]>=30 and z["days"]>=10 and z["net"]>0 and z["stress"]>0 and (z["pf"] or 0)>=1.2 and z["censored"]<=.05*max(1,z["signals"])
    return dict(hypotheses=len(rules),trainingEligible=len(ranked),features=diagnostics,candidates=candidates)
def main():
    p=argparse.ArgumentParser();p.add_argument("--manifest",required=True);p.add_argument("--from",dest="start",required=True);p.add_argument("--split",required=True);p.add_argument("--to",required=True);p.add_argument("--external");p.add_argument("--out",required=True);a=p.parse_args()
    start,split,end=map(timestamp,(a.start,a.split,a.to))
    if not start<split<end:raise ValueError("range")
    q,sha=load_quotes(a.manifest);c=Context(a.external)
    train=rows_for(q,start,split,c);later=rows_for(q,split,end,c)
    if not train or not later:raise ValueError("no usable observations")
    result=run(train,later);result.update(schema=1,validation="exploratory_not_prospective",manifestSha256=sha,externalSha256=c.sha,trainRows=len(train),laterRows=len(later),fromAt=start,splitAt=split,toAt=end,limitations=["fixed horizons, no intratrade stop or sizing","quote entry/exit within 5 seconds of minute","costs modeled per ounce","daily score heuristic, not a multiple-testing-adjusted p-value","only selected hypotheses evaluated later","historical coverage and prior inspection limit independence","no promotion"])
    pathlib.Path(a.out).write_text(json.dumps(result,indent=2));print("EDGE_RESULT",json.dumps(result,separators=(",",":")),flush=True)
if __name__=="__main__":main()
