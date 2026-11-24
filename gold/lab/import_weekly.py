import concurrent.futures as cf,csv,gzip,hashlib,json,os,pathlib,shutil,sys,time,urllib.request,datetime
from urllib.error import HTTPError
ROOT=pathlib.Path(os.environ.get("HOME","."))/"treasury-gold-research"
PIN="019f74d942545196adab8e481338fde7c4df67c4"
BASE=f"https://raw.githubusercontent.com/Touhid-HZ/xauusd-tick-data-2026/{PIN}/"
START="2026-07-15"; END="2026-11-23"
def download(url,path,limit):
    tmp=path.with_suffix(path.suffix+".part")
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"TreasuryResearch/1.0"}),timeout=35) as r, tmp.open("wb") as f:
            total=0
            while True:
                b=r.read(1024*1024)
                if not b:break
                total+=len(b)
                if total>limit:raise ValueError("oversize")
                f.write(b)
        os.replace(tmp,path)
    finally:
        if tmp.exists():tmp.unlink()
def work(r):
    name=r["file"]; week=int(r["week"])
    path=ROOT/name
    pilot=ROOT/f"w{week}.csv.gz"
    if not path.exists() and pilot.exists():os.replace(pilot,path)
    try:
        if not path.exists():download(BASE+"data/tick/"+name,path,int(r["compressed_bytes"])+1024)
        if path.stat().st_size!=r["compressed_bytes"]:raise ValueError("size mismatch")
        digest=hashlib.sha256()
        with path.open("rb") as f:
            for b in iter(lambda:f.read(1024*1024),b""):digest.update(b)
        count=0; first=None;last=None;lo=1e9;hi=0;spread_sum=0; largest_gap=0; by_hour={}
        with gzip.open(path,"rt",newline="") as f:
            reader=csv.reader(f)
            if next(reader)!=["timestamp","ask","bid","ask_volume","bid_volume"]:raise ValueError("unexpected schema")
            for row in reader:
                if len(row)!=5:raise ValueError("row length")
                t,a,b,_,_=row;a=float(a);b=float(b)
                if not (100<=b<=a<=20000) or (last and t<last) or not (r["date_from"]<=t[:10]<r["date_to_exclusive"]):raise ValueError("invalid tick")
                first=first or t;last=t;count+=1;lo=min(lo,b);hi=max(hi,a);spread_sum+=a-b
                hour=t[:13];by_hour[hour]=by_hour.get(hour,0)+1
        if count!=r["rows"] or first!=r["first_tick_utc"] or last!=r["last_tick_utc"]:raise ValueError(f"manifest mismatch {count}/{r['rows']} {first} {last}")
        result=dict(r,status="ok",sha256=digest.hexdigest(),priceMin=lo,priceMax=hi,avgSpread=spread_sum/count,observedHours=by_hour,path=name)
        print("VERIFIED",name,count,digest.hexdigest()[:12],flush=True);return result
    except Exception as e:
        print("FAILED",name,type(e).__name__,str(e)[:160],flush=True);return dict(r,status="error",error=str(e)[:160])
def main():
    ROOT.mkdir(mode=0o700,exist_ok=True)
    status=ROOT/"DATA_STATUS.json"
    if not status.exists():download(BASE+"DATA_STATUS.json",status,1024*1024)
    meta=json.loads(status.read_text());rows=[r for r in meta["files"] if r["date_from"]<END and r["date_to_exclusive"]>START]
    if not rows or rows[-1]["date_to_exclusive"]!=END:raise ValueError("coverage mismatch")
    expected=sum(r["compressed_bytes"] for r in rows)
    if shutil.disk_usage(ROOT).free<max(2*1024**3,expected*3):raise RuntimeError("insufficient disk headroom")
    with cf.ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(work,rows))
    report=dict(schema=2,source="dukascopy_third_party_archive",symbol="XAUUSD",publisher="Touhid-HZ/xauusd-tick-data-2026",sourceCommit=PIN,fromUtc=rows[0]["date_from"]+"T00:00:00Z",toUtc=END+"T00:00:00Z",requestedFromUtc=START+"T00:00:00Z",provenance="Publisher claims Dukascopy feed; local row counts, timestamps, compressed bytes and SHA256 checked, not broker verified.",files=results)
    tmp=ROOT/"archive-manifest.json.part";tmp.write_text(json.dumps(report,separators=(",",":")));os.replace(tmp,ROOT/"archive-manifest.json")
    print("ARCHIVE_SUMMARY",json.dumps(dict(files=len(results),ok=sum(r["status"]=="ok" for r in results),ticks=sum(r["rows"] for r in results if r["status"]=="ok"),bytes=expected,fromUtc=report["fromUtc"],toUtc=report["toUtc"],manifestSha256=hashlib.sha256((ROOT/"archive-manifest.json").read_bytes()).hexdigest())),flush=True)
    if any(r["status"]!="ok" for r in results):sys.exit(2)
if __name__=="__main__":main()
