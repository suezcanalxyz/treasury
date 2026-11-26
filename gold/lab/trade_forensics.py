"""Offline trade attribution and paired direction/holding-time counterfactuals.
Not a trading strategy: original entry times are endogenous to the original policy.
Post-exit observations are diagnostic only and never features known at entry.
"""
import argparse, collections, json, math, pathlib, statistics
from edge_discovery import load_quotes,label,MIN
H=(5,15,30,60)
def classify(t):
    fee=2*t["feePerSide"];R=t["stopUsdPerOz"]
    net=t["pnl"]/t["ounces"];mfe=t["mfe"]-fee;mae=t["mae"]-fee
    if net>=0:return "win_or_flat"
    if mfe>=.5*R:return "meaningful_gain_given_back"
    if mfe>0:return "small_gain_given_back"
    return "never_net_favorable"
def paired(t,q,end):
    p=(t["openedAt"],t["entryBid"],t["entryAsk"])
    cost=(t["slippagePerSide"],t["feePerSide"])
    side=t["side"];result={}
    # Exit minute at or after the requested horizon; no lookahead beyond the phase.
    for h in H:
        target=t["openedAt"]+h*MIN;k=(target+MIN-1)//MIN
        z=q.get(k)
        if not z or z[0]<target or z[0]-target>MIN+5000 or z[0]>=end:continue
        if any(i not in q for i in range(t["openedAt"]//MIN+1,k+1)):continue
        result[str(h)]={"same":label(p,z,side,cost),"reverse":label(p,z,-side,cost)}
    # Exact original exit timestamp/quote, paired reverse entry/exit. Endogenous duration.
    result["original_duration"]={"same":label(p,(t["closedAt"],t["exitBid"],t["exitAsk"]),side,cost),"reverse":label(p,(t["closedAt"],t["exitBid"],t["exitAsk"]),-side,cost)}
    for h in H:
        target=t["closedAt"]+h*MIN;k=(target+MIN-1)//MIN;z=q.get(k)
        if z and target<=z[0]<end and z[0]-target<=MIN+5000 and all(i in q for i in range(t["closedAt"]//MIN+1,k+1)):
            result["after_exit_"+str(h)]={"same":label((t["closedAt"],t["exitBid"],t["exitAsk"]),z,side,cost)}
    return result
def stats(a):
    if not a:return {"n":0,"mean":None,"pf":None}
    g=sum(max(x,0) for x in a);loss=sum(max(-x,0) for x in a)
    return {"n":len(a),"mean":statistics.mean(a),"net":sum(a),"pf":g/loss if loss else None}
def analyze(trades,q,end):
    groups=collections.defaultdict(list)
    for t in trades:
        required=("entryBid","entryAsk","exitBid","exitAsk","mfe","mae","pnl","ounces","stopUsdPerOz","feePerSide","slippagePerSide")
        if any(not isinstance(t.get(k),(int,float)) or not math.isfinite(t[k]) for k in required) or t["ounces"]<=0 or t["stopUsdPerOz"]<=0:raise ValueError("incomplete trade trace")
        if abs(paired(t,{},end)["original_duration"]["same"]-t["pnl"]/t["ounces"])>1e-6:raise ValueError("execution reconciliation failed")
        hour=t["openedAt"]//3600000%24
        session="asia" if hour<7 else "europe" if hour<13 else "us" if hour<21 else "late"
        case={"category":classify(t),"net":t["pnl"]/t["ounces"],"r":t["pnl"]/t["ounces"]/t["stopUsdPerOz"],"reason":t["reason"],"paired":paired(t,q,end)}
        for key in (("strategy",t["id"]),("strategy_session",t["id"],session),("strategy_regime",t["id"],str(t.get("entryRegime"))),("strategy_side",t["id"],str(t["side"]))):groups[key].append(case)
    result=[]
    for key,cases in sorted(groups.items()):
        vals=collections.defaultdict(list)
        for x in cases:
            for h,sides in x["paired"].items():
                for side,v in sides.items():vals[h+":"+side].append(v)
        result.append({"group":key,"actual":stats([x["net"] for x in cases]),"riskNormalized":stats([x["r"] for x in cases]),"categories":dict(collections.Counter(x["category"] for x in cases)),"exitReasons":dict(collections.Counter(x["reason"] for x in cases)),"counterfactual":{k:stats(v) for k,v in vals.items()}})
    return result
def main():
    p=argparse.ArgumentParser();p.add_argument("--manifest",required=True);p.add_argument("--replay",required=True);p.add_argument("--out",required=True);a=p.parse_args()
    q,sha=load_quotes(a.manifest);r=json.loads(pathlib.Path(a.replay).read_text())
    if r["manifestSha256"]!=sha or r.get("tradeTrace") is not True:raise ValueError("unmatched trace")
    periods=[]
    for phase in r["periods"]:
        trades=phase["tradeTrace"];expected=phase["summary"]["trades"]
        if len(trades)!=expected:raise ValueError(f"unreconciled trade count {len(trades)} != {expected}")
        periods.append({"phase":phase["phase"],"n":len(trades),"groups":analyze(trades,q,phase["to"])})
    out={"schema":1,"validation":"diagnostic_only","limitations":["original entries selected by original policy","original-duration reverse uses endogenous exit time","fixed-horizon counterfactual does not model stop/risk/portfolio","post-exit data unavailable at decision time","no independent holdout or multiplicity correction"],"periods":periods}
    pathlib.Path(a.out).write_text(json.dumps(out,indent=2))
    for phase in periods:
        for g in phase["groups"]:
            if g["group"][0]=="strategy":print("FORENSIC",json.dumps({"phase":phase["phase"],**g},separators=(",",":")),flush=True)
if __name__=="__main__":main()
