"""Treasury MT5 quote bridge, safe by design: broker observations only, NO orders.

Requires an installed/logged-in MetaTrader 5 desktop terminal and Python MetaTrader5
package on a Windows machine or supported terminal environment.

The live feed accepts only recent broker ticks; offline queued historical ticks go
to /api/gold/backfill, which cannot trigger a trade. Credentials stay on the host.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import signal
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import MetaTrader5 as mt5

VERSION = "mt5-feed/2.0"
BASE = os.environ.get("TREASURY_ENDPOINT", "https://treasury.suezcanal.xyz").rstrip("/")
if not BASE.startswith("https://"):
    raise RuntimeError("TREASURY_ENDPOINT must use HTTPS")
KEY = os.environ["TREASURY_QUOTE_KEY"]
if len(KEY) < 32:
    raise RuntimeError("TREASURY_QUOTE_KEY must contain at least 32 characters")
SYMBOL = os.environ.get("TREASURY_GOLD_SYMBOL", "XAUUSD")
if not re.fullmatch(r"[A-Za-z0-9._-]{1,32}", SYMBOL):
    raise RuntimeError("Invalid TREASURY_GOLD_SYMBOL")
INTERVAL = max(1.0, min(float(os.environ.get("TREASURY_POLL_SECONDS", "2")), 30.0))
BACKFILL_MINUTES = max(1, min(int(os.environ.get("TREASURY_RECOVERY_MINUTES", "30")), 360))
SPOOL_PATH = Path(os.environ.get("TREASURY_SPOOL_PATH", "treasury-mt5-feed.sqlite3"))
ENVIRONMENT = os.environ.get("TREASURY_MT5_ENVIRONMENT", "demo").lower()
if ENVIRONMENT not in ("demo", "live"):
    raise RuntimeError("Environment must be demo or live")
EXPECTED_LOGIN = os.environ.get("TREASURY_MT5_ACCOUNT_LOGIN")
EXPECTED_SERVER = os.environ.get("TREASURY_MT5_BROKER_SERVER")
STOP = False
LAST_HEARTBEAT = 0.0
LAST_TICK_MSC = 0
SOURCE_ID = None
CLIENT_LOGIN = ""
BROKER_SERVER = ""
LAST_ERROR = ""
LAST_OBSERVED = None

def stopping(_signum, _frame):
    global STOP
    STOP = True

signal.signal(signal.SIGINT, stopping)
signal.signal(signal.SIGTERM, stopping)

def utc(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat(timespec="milliseconds")

def source_id(login: str) -> str:
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", str(login))[:32]
    return os.environ.get("TREASURY_FEED_SOURCE_ID", f"mt5-{safe}-gold")[:79]

def connection() -> sqlite3.Connection:
    SPOOL_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(SPOOL_PATH)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=FULL")
    conn.execute("""CREATE TABLE IF NOT EXISTS ticks (
      symbol TEXT NOT NULL, time_msc INTEGER NOT NULL, bid REAL NOT NULL, ask REAL NOT NULL,
      PRIMARY KEY(symbol,time_msc))""")
    conn.commit()
    return conn

def record(conn, timestamp, bid, ask):
    if timestamp <= 0 or bid <= 0 or ask < bid:
        return
    conn.execute("INSERT OR IGNORE INTO ticks VALUES (?,?,?,?)",
                 (SYMBOL, int(timestamp), float(bid), float(ask)))
    conn.commit()

def delete_tick(conn, timestamp):
    conn.execute("DELETE FROM ticks WHERE symbol=? AND time_msc=?", (SYMBOL, int(timestamp)))
    conn.commit()

def json_post(path, payload, timeout=8):
    data = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    request = Request(BASE + path, data=data, headers={
      "Content-Type": "application/json",
      "Authorization": "Bearer " + KEY,
      "User-Agent": VERSION,
    }, method="POST")
    with urlopen(request, timeout=timeout) as response:
        result = response.read(8192)
        return json.loads(result) if result else {"ok": True}

def heartbeat(state, error=""):
    global LAST_HEARTBEAT
    if time.monotonic() - LAST_HEARTBEAT < 15:
        return
    payload = dict(
      sourceId=SOURCE_ID or "mt5-unavailable-gold",
      brokerServer=re.sub(r"[^A-Za-z0-9._:-]", "_", BROKER_SERVER),
      accountLogin=CLIENT_LOGIN,
      symbol=SYMBOL,
      environment=ENVIRONMENT,
      workerVersion=VERSION,
      state=state,
      error=error[:300],
      lastTickAt=utc(LAST_OBSERVED) if LAST_OBSERVED else None,
    )
    try:
        json_post("/api/gold/feed-health", payload)
        LAST_HEARTBEAT = time.monotonic()
    except (HTTPError, URLError, TimeoutError) as exc:
        print(f"[heartbeat] unavailable: {type(exc).__name__}", flush=True)

def tick_packet(t, symbol=SYMBOL):
    ms = int(t.time_msc or int(t.time) * 1000)
    return dict(symbol=symbol, bid=float(t.bid), ask=float(t.ask),
                tickAt=utc(ms), sourceId=SOURCE_ID)

def verify_account():
    global CLIENT_LOGIN, BROKER_SERVER, SOURCE_ID
    terminal = mt5.terminal_info()
    account = mt5.account_info()
    if not terminal or not terminal.connected or not account:
        raise RuntimeError("MT5 terminal is disconnected")
    if EXPECTED_LOGIN and int(EXPECTED_LOGIN) != int(account.login):
        raise RuntimeError("MT5 account does not match TREASURY_MT5_ACCOUNT_LOGIN")
    if EXPECTED_SERVER and EXPECTED_SERVER != str(account.server):
        raise RuntimeError("MT5 broker server does not match TREASURY_MT5_BROKER_SERVER")
    CLIENT_LOGIN = str(account.login)
    BROKER_SERVER = str(account.server)
    SOURCE_ID = source_id(CLIENT_LOGIN)
    if not mt5.symbol_select(SYMBOL, True):
        raise RuntimeError("Gold symbol unavailable in Market Watch: " + SYMBOL)
    info = mt5.symbol_info(SYMBOL)
    if not info or not info.visible:
        raise RuntimeError("Broker gold symbol not visible")
    return account

def prove_readonly_bridge():
    secret = os.environ.get("TREASURY_MT5_BRIDGE_SECRET", "")
    identifier = os.environ.get("TREASURY_MT5_CONNECTION_ID", "")
    nonce = os.environ.get("TREASURY_MT5_CHALLENGE_NONCE", "")
    if not (secret and identifier and nonce):
        return
    if len(secret) < 32:
        raise RuntimeError("Bridge secret must contain at least 32 characters")
    stamp = int(time.time() * 1000)
    canonical = f"{identifier}:{nonce}:{CLIENT_LOGIN}:{BROKER_SERVER}:{stamp}:READONLY"
    signature = hmac.new(secret.encode(), canonical.encode(), hashlib.sha256).hexdigest()
    payload = dict(connection_id=identifier, nonce=nonce, login=CLIENT_LOGIN,
                   server=BROKER_SERVER, timestamp=stamp, access="read_only")
    req = Request(BASE + "/api/gold/mt5-bridge", data=json.dumps(payload).encode(),
                  headers={"Content-Type": "application/json",
                           "x-treasury-bridge-signature": signature}, method="POST")
    with urlopen(req, timeout=8) as response:
        print("[MT5] broker account verified read-only:", response.status, flush=True)

def recover_broker_history(conn):
    """Copy broker ticks from terminal after reconnect; never execute on these."""
    since = datetime.now(timezone.utc) - timedelta(minutes=BACKFILL_MINUTES)
    data = mt5.copy_ticks_from(SYMBOL, since, 5000, mt5.COPY_TICKS_ALL)
    if data is None:
        print("[recovery] broker history not available", flush=True)
        return
    observations = []
    for t in data:
        ms = int(t["time_msc"] or int(t["time"]) * 1000)
        bid, ask = float(t["bid"]), float(t["ask"])
        if bid > 0 and ask >= bid:
            observations.append((SYMBOL, ms, bid, ask))
    conn.executemany("INSERT OR IGNORE INTO ticks VALUES (?,?,?,?)", observations)
    conn.commit()
    print(f"[recovery] broker observations queued: {len(observations)}", flush=True)

def import_broker_candles():
    """Bootstrap real broker M1 candles for the chart only. No trade callbacks."""
    until = datetime.now(timezone.utc)
    since = until - timedelta(days=max(1, min(int(os.environ.get(
        "TREASURY_BROKER_HISTORY_DAYS", "7")), 28)))
    bars = mt5.copy_rates_range(SYMBOL, mt5.TIMEFRAME_M1, since, until)
    if bars is None or not len(bars):
        print("[M1] broker has no history available; chart will use reference futures", flush=True)
        return
    count = 0
    for offset in range(0, len(bars), 200):
        batch = []
        for b in bars[offset:offset + 200]:
            stamp = int(b["time"])
            if stamp <= 0:
                continue
            batch.append({
                "bucket": datetime.fromtimestamp(stamp, timezone.utc).isoformat(),
                "open": float(b["open"]), "high": float(b["high"]),
                "low": float(b["low"]), "close": float(b["close"]),
                "tickVolume": int(b["tick_volume"]), "spreadPoints": int(b["spread"]),
            })
        if not batch:
            continue
        payload = dict(sourceId=SOURCE_ID, symbol=SYMBOL,
                       brokerServer=re.sub(r"[^A-Za-z0-9._:-]", "_", BROKER_SERVER),
                       accountLogin=CLIENT_LOGIN, environment=ENVIRONMENT,
                       bars=batch)
        result = json_post("/api/gold/broker-history", payload, timeout=20)
        if not result.get("ok") or result.get("mode") != "broker_history_only":
            raise RuntimeError("Broker M1 historical import was not acknowledged")
        count += len(batch)
    print(f"[M1] real broker historical bars imported: {count}", flush=True)

def flush_history(conn):
    # Replay ONLY to historical endpoint: it never triggers paper or live execution.
    cutoff = int((time.time() - 60) * 1000)
    rows = conn.execute("SELECT time_msc,bid,ask FROM ticks WHERE symbol=? AND time_msc<? "
                        "ORDER BY time_msc LIMIT 200", (SYMBOL, cutoff)).fetchall()
    if not rows:
        return 0
    payload = dict(sourceId=SOURCE_ID, symbol=SYMBOL, brokerServer=re.sub(
        r"[^A-Za-z0-9._:-]", "_", BROKER_SERVER),
        accountLogin=CLIENT_LOGIN, environment=ENVIRONMENT,
        ticks=[dict(bid=bid, ask=ask, tickAt=utc(ms)) for ms,bid,ask in rows])
    result = json_post("/api/gold/backfill", payload, timeout=15)
    if not result.get("ok") or result.get("mode") != "historical_only":
        raise RuntimeError("Historical backfill was not acknowledged")
    conn.executemany("DELETE FROM ticks WHERE symbol=? AND time_msc=?",
                     [(SYMBOL, ms) for ms,_,_ in rows])
    conn.commit()
    return len(rows)

def send_latest(conn, tick):
    global LAST_TICK_MSC, LAST_OBSERVED
    packet = tick_packet(tick)
    ms = int(tick.time_msc or int(tick.time) * 1000)
    LAST_OBSERVED = ms
    if ms == LAST_TICK_MSC:
        pending = conn.execute("SELECT 1 FROM ticks WHERE symbol=? AND time_msc=?",
                               (SYMBOL, ms)).fetchone()
        if not pending:
            return
    else:
        LAST_TICK_MSC = ms
        record(conn, ms, packet["bid"], packet["ask"])
    if int(time.time() * 1000) - ms > 30000:
        # The terminal can cache a stale last tick when the market is closed.
        return
    result = json_post("/api/gold/quote", packet)
    if not result.get("ok", False):
        raise RuntimeError("Live quote endpoint did not acknowledge")
    delete_tick(conn, ms)

def run():
    global LAST_ERROR
    db = connection()
    backoff = 1.0
    last_history_flush = 0.0
    while not STOP:
        connected = False
        try:
            if not mt5.initialize():
                raise RuntimeError("MT5 initialize failed")
            verify_account()
            connected = True
            try:
                prove_readonly_bridge()
            except (HTTPError, URLError, TimeoutError, RuntimeError) as error:
                print(f"[MT5] account proof pending: {type(error).__name__}",flush=True)
            recover_broker_history(db)
            try:
                import_broker_candles()
            except (HTTPError, URLError, TimeoutError, RuntimeError) as error:
                print(f"[M1] import postponed: {type(error).__name__}", flush=True)
            print(f"[MT5] connected to {BROKER_SERVER}, gold {SYMBOL}, read-only", flush=True)
            backoff = 1.0
            while not STOP:
                tick = mt5.symbol_info_tick(SYMBOL)
                if not tick:
                    raise RuntimeError("MT5 broker quote unavailable")
                stamp = int(tick.time_msc or int(tick.time)*1000)
                if stamp>0 and time.time()*1000-stamp<60000:
                    heartbeat("connected")
                else:
                    heartbeat("stale", "No fresh XAUUSD broker tick")
                try:
                    send_latest(db,tick)
                except (HTTPError,URLError,TimeoutError,RuntimeError) as error:
                    print(f"[live] upload failed: {type(error).__name__}",flush=True)
                if time.monotonic()-last_history_flush>15:
                    try:
                        flush_history(db)
                    except (HTTPError,URLError,TimeoutError,RuntimeError) as error:
                        print(f"[backfill] delayed: {type(error).__name__}",flush=True)
                    last_history_flush=time.monotonic()
                if not mt5.terminal_info() or not mt5.terminal_info().connected:
                    raise RuntimeError("MT5 terminal disconnected")
                time.sleep(INTERVAL)
        except (RuntimeError,HTTPError,URLError,TimeoutError) as error:
            LAST_ERROR=str(error)
            print(f"[MT5] {type(error).__name__}: {LAST_ERROR[:150]}",flush=True)
            heartbeat("disconnected" if not connected else "error",LAST_ERROR)
            time.sleep(backoff)
            backoff=min(60.0,backoff*2)
        finally:
            mt5.shutdown()
    db.close()

if __name__ == "__main__":
    run()
