"""Read public Dukascopy M1 bid candles, aggregate complete M15 intervals.
Historical availability is simulated with a conservative fixed 60s lag, not observed receipt.
Integer feed prices are retained in native encoded units; only within-series direction/returns used.
No credentials, orders, interpolation or yield substitution. Do not publish raw data.
"""
import argparse, concurrent.futures, datetime as dt, hashlib, json, lzma, math, pathlib, struct, time, urllib.request, urllib.error
SYMBOLS={"XAGUSD":"XAGUSD","DXY":"DOLLARIDXUSD","USTBOND":"USTBONDTRUSD","US500_PROXY":"USA500IDXUSD","VOL_PROXY":"VOLIDXUSD"}
DAY=86400000
STEP=900000
def decode(data,day,series):
    raw=lzma.decompress(data)
    if len(raw)%24 or len(raw)>1440*24:raise ValueError("invalid candle payload")
    minutes={}
    for t,o,c,lo,hi,v in struct.iter_unpack(">5If",raw):
        if t%60 or not 0<=t<86400 or t in minutes or not 0<lo<=min(o,c)<=max(o,c)<=hi or not math.isfinite(v) or v<0:raise ValueError("invalid candle")
        minutes[t]=(c,v)
    rows=[]
    for start in range(0,86400,900):
        group=[minutes.get(t) for t in range(start,start+900,60)]
        if any(x is None for x in group) or not any(x[1]>0 for x in group):continue
        at=day+1000*(start+900)
        rows.append(dict(series=series,value=group[-1][0],observedAt=at,knownAt=at+60000,cadence="M15",source="dukascopy_bid_archive",verified=True,contextOnly=False,availability="simulated_bar_close_plus_60s",units="native_encoded_price"))
    return rows
def fetch_one(item):
    series,date=item;symbol=SYMBOLS[series]
    url=f"https://datafeed.dukascopy.com/datafeed/{symbol}/{date.year}/{date.month-1:02d}/{date.day:02d}/BID_candles_min_1.bi5"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"TreasuryResearch/1.0"}),timeout=20) as res:data=res.read(1024*1024+1)
            if len(data)>1024*1024:raise ValueError("oversize")
            if not data:return [],dict(series=series,date=str(date),status="empty")
            stamp=int(dt.datetime.combine(date,dt.time(),dt.timezone.utc).timestamp()*1000)
            rows=decode(data,stamp,series)
            return rows,dict(series=series,date=str(date),status="ok" if rows else "empty",rows=len(rows),sha256=hashlib.sha256(data).hexdigest())
        except urllib.error.HTTPError as e:
            if e.code==404:return [],dict(series=series,date=str(date),status="missing")
        except (OSError,ValueError,lzma.LZMAError):pass
        time.sleep(attempt+1)
    return [],dict(series=series,date=str(date),status="error")
def main():
    p=argparse.ArgumentParser();p.add_argument("--from",dest="start",required=True);p.add_argument("--to",required=True);p.add_argument("--out",required=True);p.add_argument("--series",default="XAGUSD,DXY,USTBOND");a=p.parse_args()
    start,end=map(dt.date.fromisoformat,(a.start,a.to))
    if not 0<(end-start).days<=100 or end>dt.datetime.now(dt.timezone.utc).date():raise ValueError("invalid completed date range")
    selected=a.series.split(",")
    if not selected or len(set(selected))!=len(selected) or any(s not in SYMBOLS for s in selected):raise ValueError("invalid series")
    tasks=[(s,start+dt.timedelta(days=i)) for i in range((end-start).days) for s in selected]
    rows=[];status=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for obs,meta in pool.map(fetch_one,tasks):rows.extend(obs);status.append(meta)
    counts={s:sum(r["series"]==s for r in rows) for s in selected}
    coverage={s:sum(r["series"]==s and r["status"]=="ok" for r in status) for s in selected}
    print("INTERMARKET_IMPORT",json.dumps(dict(counts=counts,days=coverage,status=status),separators=(",",":")),flush=True)
    if min(counts.values())<100 or min(coverage.values())<int((end-start).days*.45):raise RuntimeError("insufficient intermarket coverage")
    out=pathlib.Path(a.out);out.parent.mkdir(parents=True,exist_ok=True);tmp=out.with_suffix(".tmp")
    tmp.write_text(json.dumps(dict(schema=1,observations=rows,provenance=dict(availability="simulated close+60s",files=status)),separators=(",",":")));tmp.replace(out)
if __name__=="__main__":main()
