"""Export MT5 broker history without orders or sending broker credentials.
Run on the Windows user session that owns the already logged-in MT5 terminal.
Refuse non-UTC-looking epochs unless an explicit historical UTC offset is supplied.
Historical DST/offset must be checked per requested interval; split exports at changes.
"""
import argparse
import gzip
import hashlib
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from dukascopy_archive import utc, hourly, atomic

def main():
    import MetaTrader5 as mt5
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--start",required=True);p.add_argument("--end",required=True)
    p.add_argument("--output",required=True);p.add_argument("--manifest",required=True)
    p.add_argument("--symbol",default="XAUUSD");p.add_argument("--offset-seconds",type=int,default=0)
    p.add_argument("--confirm-offset",action="store_true")
    a=p.parse_args();start,end=utc(a.start),utc(a.end)
    if not start<end<=datetime.now(timezone.utc) or any(d.minute or d.second or d.microsecond for d in (start,end)):
        p.error("Specify complete historical UTC hours")
    if a.offset_seconds and not a.confirm_offset:p.error("Historical UTC offset must be independently confirmed")
    if not mt5.initialize():raise RuntimeError("MT5 terminal unavailable")
    output=Path(a.output);tmp=output.with_name(output.name+".tmp")
    rows=[]
    try:
        account=mt5.account_info();terminal=mt5.terminal_info()
        if not account or not terminal or not terminal.connected or not mt5.symbol_select(a.symbol,True):
            raise RuntimeError("Connected terminal and exact broker symbol required")
        spec=mt5.symbol_info(a.symbol)
        if not spec:raise RuntimeError("Missing contract specification")
        # No account login, password, balance or credentials in archive.
        contract={k:float(getattr(spec,k)) for k in ("trade_contract_size","trade_tick_size","volume_min","volume_step","volume_max")}
        shift=timedelta(seconds=a.offset_seconds)
        with gzip.open(tmp,"wt",encoding="utf-8") as f:
            last=-1
            for h in hourly(start,end):
                lo=int(h.timestamp()*1000);hi=lo+3600000
                # Broker-specific time correction is explicit and recorded; never inferred.
                data=mt5.copy_ticks_range(a.symbol,h+shift,h+timedelta(hours=1)+shift,mt5.COPY_TICKS_ALL)
                if data is None:
                    rows.append(dict(hour=h.isoformat(),status="error",ticks=0));continue
                count=0
                for t in data:
                    raw=int(t["time_msc"]);stamp=raw-a.offset_seconds*1000
                    if stamp<lo or stamp>=hi:continue
                    bid,ask=float(t["bid"]),float(t["ask"])
                    if not 0<bid<=ask or stamp<last:raise ValueError("invalid broker tick")
                    last=stamp;count+=1
                    f.write(json.dumps(dict(at=stamp,bid=bid,ask=ask,rawBrokerMs=raw),separators=(",",":"))+"\n")
                rows.append(dict(hour=h.isoformat(),status="ok" if count else "empty",ticks=count))
        os.replace(tmp,output)
        with output.open("rb") as f:checksum=hashlib.file_digest(f,"sha256").hexdigest()
        manifest=dict(schema=1,source="mt5",symbol="XAUUSD",brokerSymbol=a.symbol,brokerServer=str(account.server),
                      environment="demo" if account.trade_mode==0 else "live_readonly",
                      fromUtc=start.isoformat(),toUtc=end.isoformat(),offsetSeconds=a.offset_seconds,
                      contract=contract,archiveSha256=checksum,hours=rows)
        atomic(Path(a.manifest),json.dumps(manifest,indent=2).encode())
        print(json.dumps(dict(ticks=sum(r["ticks"] for r in rows),hours=len(rows),contract=contract)))
        if any(r["status"]=="error" for r in rows):raise SystemExit(2)
    finally:
        mt5.shutdown()
        if tmp.exists():tmp.unlink()

if __name__=="__main__":
    main()
