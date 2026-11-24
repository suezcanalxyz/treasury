"""Read-only historical archive. No live feed POST and no trading API.
Dukascopy hourly BI5 raw files are retained, with per-hour SHA256 and manifest.
Use --scale explicitly (1000 for XAUUSD hourly tick format; verify against source).
"""
import argparse
import concurrent.futures
import gzip
import hashlib
import json
import lzma
import math
import os
import struct
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

RECORD = struct.Struct(">IIIff")
ROOT = "https://datafeed.dukascopy.com/datafeed/XAUUSD"

def utc(s):
    d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if d.tzinfo is None:
        raise ValueError("use explicit UTC offset or Z")
    return d.astimezone(timezone.utc)

def hourly(start, end):
    while start < end:
        yield start
        start += timedelta(hours=1)

def decode(raw, start, scale):
    data = lzma.decompress(raw) if raw else b""
    if len(data) % RECORD.size:
        raise ValueError("incomplete BI5 record")
    base = int(start.timestamp() * 1000)
    last = -1
    for offset, ask, bid, av, bv in RECORD.iter_unpack(data):
        if not 0 <= offset < 3600000 or offset < last:
            raise ValueError("bad hourly timestamp")
        last = offset
        bid, ask = bid / scale, ask / scale
        # Guard against misplaced decimal point; not an automatic scale guess.
        if not 100 <= bid <= ask <= 20000 or not all(map(math.isfinite, (av, bv))) or min(av, bv) < 0:
            raise ValueError("bad price/volume; verify provider point scale")
        yield dict(at=base + offset, bid=bid, ask=ask, askVolume=av, bidVolume=bv)

def atomic(path, data):
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)

def fetch_hour(root, hour, scale):
    suffix = f"{hour:%Y}/{hour.month-1:02d}/{hour:%d}/{hour:%H}h_ticks.bi5"
    url = ROOT + "/" + suffix
    path = root / "raw" / suffix
    path.parent.mkdir(parents=True, exist_ok=True)
    meta = dict(source="dukascopy", symbol="XAUUSD", hour=hour.isoformat(), url=url, scale=scale)
    for retry in range(3):
        try:
            raw = path.read_bytes() if path.exists() else None
            if raw is None:
                with urlopen(Request(url, headers={"User-Agent":"TreasuryResearch/1.0"}), timeout=20) as r:
                    raw = r.read(16_000_001)
                if len(raw) > 16_000_000:
                    raise ValueError("unexpected oversized hourly response")
            n = sum(1 for _ in decode(raw, hour, scale))
            if not path.exists():
                atomic(path, raw)
            return dict(meta, status="ok" if n else "empty", ticks=n,
                        path=str(path.relative_to(root)), sha256=hashlib.sha256(raw).hexdigest(),
                        observedAt=datetime.now(timezone.utc).isoformat())
        except HTTPError as exc:
            if exc.code == 404:
                return dict(meta, status="missing", http=404, ticks=0)
            if retry == 2:
                return dict(meta, status="error", http=exc.code, ticks=0)
        except Exception as exc:
            if retry == 2:
                return dict(meta, status="error", error=type(exc).__name__, ticks=0)
        time.sleep(2**retry)
    raise AssertionError("unreachable")

def import_range(args):
    start, end = utc(args.start), utc(args.end)
    if any(d.minute or d.second or d.microsecond for d in (start,end)) or not start < end <= datetime.now(timezone.utc):
        raise ValueError("use complete past UTC hours")
    root = Path(args.archive)
    root.mkdir(parents=True, exist_ok=True)
    manifest = root / ("manifest-" + start.strftime("%Y%m%dT%H") + "-" + end.strftime("%Y%m%dT%H") + ".json")
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        rows = list(pool.map(lambda h: fetch_hour(root,h,args.scale), hourly(start,end)))
    result = dict(schema=1,source="dukascopy",symbol="XAUUSD",fromUtc=start.isoformat(),
                  toUtc=end.isoformat(),scale=args.scale,hours=rows)
    atomic(manifest, json.dumps(result,indent=2).encode())
    print(json.dumps(dict(manifest=str(manifest),hours=len(rows),ticks=sum(r["ticks"] for r in rows),
                          status={s:sum(r["status"]==s for r in rows) for s in ("ok","empty","missing","error")})))
    if any(r["status"]=="error" for r in rows):
        raise SystemExit(2)

def export_range(args):
    manifest = Path(args.manifest)
    data = json.loads(manifest.read_text())
    root = manifest.parent
    out = Path(args.output)
    tmp = out.with_name(out.name + ".tmp")
    with gzip.open(tmp,"wt",encoding="utf-8") as f:
        for hour in data["hours"]:
            if hour["status"] != "ok":
                continue
            path = root / hour["path"]
            raw = path.read_bytes()
            if hashlib.sha256(raw).hexdigest() != hour["sha256"]:
                raise ValueError("archive checksum mismatch")
            for tick in decode(raw,utc(hour["hour"]),data["scale"]):
                f.write(json.dumps(tick,separators=(",",":"))+"\n")
    os.replace(tmp,out)
    print(str(out))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest="action",required=True)
    a=sub.add_parser("import");a.add_argument("--start",required=True);a.add_argument("--end",required=True)
    a.add_argument("--archive",required=True);a.add_argument("--scale",type=int,choices=(1000,),required=True)
    a.add_argument("--workers",type=int,choices=range(1,5),default=2)
    b=sub.add_parser("export");b.add_argument("--manifest",required=True);b.add_argument("--output",required=True)
    args=p.parse_args()
    (import_range if args.action=="import" else export_range)(args)

if __name__=="__main__":
    main()
