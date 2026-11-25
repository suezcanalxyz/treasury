"""Pinned public research archives; run only on ephemeral CI or dedicated Treasury storage."""
import argparse, concurrent.futures, csv, datetime as dt, gzip, hashlib, json, pathlib, re, shutil, urllib.request
PINS={2025:"9be4b51685e4355cdcbdf7de77a13b74a965017d",2026:"019f74d942545196adab8e481338fde7c4df67c4"}
HEADER=["timestamp","ask","bid","ask_volume","bid_volume"]
def base(year):
    return f"https://raw.githubusercontent.com/Touhid-HZ/xauusd-tick-data-{year}/{PINS[year]}/"
def download(url,path,limit):
    tmp=path.with_suffix(path.suffix+".part")
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"TreasuryResearch/3.0"}),timeout=60) as r,tmp.open("wb") as f:
            total=0
            while True:
                b=r.read(1024*1024)
                if not b:break
                total+=len(b)
                if total>limit:raise ValueError("download size limit")
                f.write(b)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)
def metadata(year,root):
    p=root/f"status-{year}.json"
    download(base(year)+"DATA_STATUS.json",p,1024*1024)
    m=json.loads(p.read_text())
    rows=m.get("files") or m["years"][str(year)]["files"]
    return [dict(r,year=year) for r in rows]
def verify(r,root):
    name=r["file"]
    if not re.fullmatch(r"XAUUSD_\d{4}_w\d{2}\.csv\.gz",name):raise ValueError("unexpected path")
    p=root/name
    if not p.exists():download(base(r["year"])+"data/tick/"+name,p,r["compressed_bytes"])
    if p.stat().st_size!=r["compressed_bytes"]:raise ValueError("compressed size mismatch "+name)
    h=hashlib.sha256()
    with p.open("rb") as f:
        for b in iter(lambda:f.read(1024*1024),b""):h.update(b)
    count=0;first=None;last=None;spread=0.;lo=float("inf");hi=0.;duplicates=0;maxgap=0
    with gzip.open(p,"rt",newline="") as f:
        reader=csv.reader(f)
        if next(reader)!=HEADER:raise ValueError("header mismatch")
        for row in reader:
            if len(row)!=5:raise ValueError("invalid row length")
            t,a,b,_,_=row;a=float(a);b=float(b)
            if not (100<=b<=a<=20000 and r["date_from"]<=t[:10]<r["date_to_exclusive"]) or (last and t<last):raise ValueError("invalid tick "+name)
            if last==t:duplicates+=1
            first=first or t;last=t;count+=1;spread+=a-b;lo=min(lo,b);hi=max(hi,a)
    if count!=r["rows"] or first!=r["first_tick_utc"] or last!=r["last_tick_utc"]:raise ValueError("publisher metadata mismatch "+name)
    print("VERIFIED",name,count,h.hexdigest(),flush=True)
    return dict(r,status="ok",path=name,sha256=h.hexdigest(),avgSpread=spread/count,priceMin=lo,priceMax=hi,duplicateTimestampRows=duplicates)
def main():
    p=argparse.ArgumentParser();p.add_argument("--root",required=True);p.add_argument("--from",dest="start",required=True);p.add_argument("--to",required=True)
    a=p.parse_args();root=pathlib.Path(a.root);root.mkdir(parents=True,exist_ok=True)
    start=dt.date.fromisoformat(a.start);end=dt.date.fromisoformat(a.to)
    if not dt.date(2025,1,1)<=start<end<=dt.date(2026,11,23):raise ValueError("outside pinned coverage")
    warm=max(dt.date(2025,1,1),start-dt.timedelta(days=21))
    rows=[r for y in PINS if warm.year<=y<=end.year for r in metadata(y,root) if r["date_from"]<end.isoformat() and r["date_to_exclusive"]>warm.isoformat()]
    rows.sort(key=lambda r:r["date_from"])
    if not rows or rows[0]["date_from"]>warm.isoformat() or rows[-1]["date_to_exclusive"]<end.isoformat() or any(a["date_to_exclusive"]!=b["date_from"] for a,b in zip(rows,rows[1:])):raise ValueError("incomplete archive range")
    if shutil.disk_usage(root).free<max(2*1024**3,sum(r["compressed_bytes"] for r in rows)*2):raise ValueError("insufficient disk")
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:files=list(pool.map(lambda r:verify(r,root),rows))
    m=dict(schema=2,source="dukascopy_third_party_archive",symbol="XAUUSD",publisher="Touhid-HZ",sourceCommit=PINS,fromUtc=rows[0]["date_from"]+"T00:00:00Z",toUtc=rows[-1]["date_to_exclusive"]+"T00:00:00Z",files=files,provenance="Pinned publisher mirror; not independent broker verification")
    tmp=root/"manifest.json.part";tmp.write_text(json.dumps(m,sort_keys=True,separators=(",",":")));tmp.replace(root/"manifest.json")
    print("ARCHIVE_SUMMARY",json.dumps({"files":len(files),"ticks":sum(r["rows"] for r in files),"compressedBytes":sum(r["compressed_bytes"] for r in files),"coverage":[m["fromUtc"],m["toUtc"]]}),flush=True)
if __name__=="__main__":main()
