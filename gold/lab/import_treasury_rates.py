"""Official US Treasury daily nominal/real yields, no API key.
Historical publication timestamp not observed: apply a conservative 48-hour lag.
Downloaded current-vintage values are exploratory; not a vintage-certified backtest.
"""
import argparse, datetime as dt, hashlib, json, math, pathlib, urllib.request, urllib.parse, xml.etree.ElementTree as ET
DAY=86400000
BASE="https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml"
FIELDS={"daily_treasury_yield_curve":{"BC_2YEAR":"UST_NOM2","BC_10YEAR":"UST_NOM10"},"daily_treasury_real_yield_curve":{"TC_10YEAR":"UST_REAL10"}}
def local(tag):return tag.rsplit("}",1)[-1]
def decode(raw,kind):
    root=ET.fromstring(raw);rows={}
    for p in root.iter():
        if local(p.tag)!="properties":continue
        v={local(x.tag):x.text for x in p}
        stamp=v.get("NEW_DATE") or v.get("Date") or v.get("date")
        if not stamp:continue
        date=dt.date.fromisoformat(stamp[:10])
        for field,series in FIELDS[kind].items():
            if v.get(field) is None or not v[field].strip():continue
            value=float(v[field])
            if not math.isfinite(value) or abs(value)>30:raise ValueError("invalid yield")
            if (series,date) in rows:raise ValueError("duplicate yield")
            rows[series,date]=value
    if not rows:raise ValueError("no official yield observations")
    return rows
def fetch(kind,year):
    url=BASE+"?"+urllib.parse.urlencode({"data":kind,"field_tdr_date_value":year})
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"TreasuryResearch/1.0"}),timeout=30) as response:
        raw=response.read(8*1024*1024+1)
    if len(raw)>8*1024*1024:raise ValueError("oversize")
    return decode(raw,kind),dict(kind=kind,year=year,sha256=hashlib.sha256(raw).hexdigest(),url=url)
def observations(rows,start,end):
    result=[];previous={}
    for (series,date),value in sorted(rows.items(),key=lambda x:(x[0][0],x[0][1])):
        at=int(dt.datetime.combine(date,dt.time(),dt.timezone.utc).timestamp()*1000)
        p=previous.get(series);previous[series]=(date,value)
        if not start<=date<end:continue
        common=dict(observedAt=at,knownAt=at+2*DAY,cadence="daily",source="US_TREASURY_XML",verified=True,contextOnly=True,availability="simulated_date_plus_48h",units="percentage_points")
        result.append(dict(series=series,value=value,**common))
        if p and 0<(date-p[0]).days<=7:result.append(dict(series=series+"_CHANGE",value=value-p[1],**common))
    return result
def main():
    p=argparse.ArgumentParser();p.add_argument("--from",dest="start",required=True);p.add_argument("--to",required=True);p.add_argument("--out",required=True);a=p.parse_args()
    start,end=map(dt.date.fromisoformat,(a.start,a.to));warm=start-dt.timedelta(days=14)
    if not 0<(end-start).days<=100:raise ValueError("invalid range")
    rows={};files=[]
    for year in range(warm.year,end.year+1):
        for kind in FIELDS:
            data,meta=fetch(kind,year);rows.update(data);files.append(meta)
    obs=observations(rows,warm,end);counts={s:sum(x["series"]==s for x in obs) for s in ("UST_NOM2","UST_NOM10","UST_REAL10")}
    if min(counts.values())<10:raise RuntimeError("insufficient official daily coverage")
    out=pathlib.Path(a.out);out.parent.mkdir(parents=True,exist_ok=True);tmp=out.with_suffix(".tmp")
    tmp.write_text(json.dumps(dict(schema=1,observations=obs,provenance=dict(files=files,availability="simulated_date_plus_48h",vintage="current_download")),separators=(",",":")));tmp.replace(out)
    print("TREASURY_RATES",json.dumps(counts),flush=True)
if __name__=="__main__":main()
