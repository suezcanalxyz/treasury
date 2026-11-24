# Treasury Connect v4 - Windows x64. Run as your normal Windows user.
$ErrorActionPreference = "Stop"
if (-not [Environment]::Is64BitOperatingSystem) { throw "Windows x64 required" }
$App = Join-Path $env:LOCALAPPDATA "Suez\TreasuryConnect"
New-Item -ItemType Directory -Path $App -Force | Out-Null
function Get-Python {
    if (Get-Command py.exe -ErrorAction SilentlyContinue) {
        $p = & py.exe -3.12 -c "import sys; print(sys.executable)" 2>$null
        if ($LASTEXITCODE -eq 0 -and $p) { return [string]$p }
    }
    $p = Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"
    if (Test-Path $p) { return $p }
}
$Python = Get-Python
if (-not $Python) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "Install Python 3.12 x64 from python.org and retry" }
    & winget install --id Python.Python.3.12 --exact --scope user --architecture x64 --source winget --accept-source-agreements
    $Python = Get-Python
    if (-not $Python) { throw "Python 3.12 not detected. Reopen PowerShell and retry" }
}
& $Python -c "import struct; assert struct.calcsize('P') == 8"
if ($LASTEXITCODE -ne 0) { throw "Python x64 required" }
$Venv = Join-Path $App "venv\Scripts\python.exe"
if (-not (Test-Path $Venv)) {
    & $Python -m venv (Join-Path $App "venv")
    if ($LASTEXITCODE -ne 0) { throw "Virtual environment failed" }
}
& $Venv -m pip install --only-binary=:all: "MetaTrader5==5.0.6231" "keyring==25.7.0"
if ($LASTEXITCODE -ne 0) { throw "Dependencies failed" }
$Launcher = Join-Path $App "mt5_start.py"
@'
"""Single MT5 demo/live companion. Broker orders require server feature gates and explicit local consent."""
import ctypes
from ctypes import wintypes
from datetime import datetime, timezone
import getpass
import json
import math
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import webbrowser
from pathlib import Path
from mt5_execution import ExecutionAdapter

import MetaTrader5 as mt5
import keyring
from keyring.backends.Windows import WinVaultKeyring

ORIGIN = "https://treasury.suezcanal.xyz"
SERVICE = "Suez Treasury MT5"
USER = "paired-device"
SYMBOL = "XAUUSD"


def post(path, body, credential=None):
    headers = {"Content-Type": "application/json"}
    if credential:
        headers["Authorization"] = "Bearer " + credential
    request = Request(ORIGIN + path, data=json.dumps(body, allow_nan=False).encode(),
                      headers=headers, method="POST")
    with urlopen(request, timeout=6) as response:
        data = response.read()
        return json.loads(data) if data else {}


def utc(ms):
    return datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat(timespec="milliseconds")


def quote_packet(tick, server, now_ms):
    raw = int(tick.time_msc or int(tick.time) * 1000)
    offset = 0
    # Only the previously observed MetaQuotes-Demo UTC+2 clock is supported.
    # Never turn an old cached quote into a current quote.
    if server == "MetaQuotes-Demo" and abs(raw - now_ms - 7200000) <= 5000:
        offset = 7200
    stamp = raw - offset * 1000
    bid, ask = float(tick.bid), float(tick.ask)
    if not (math.isfinite(bid) and math.isfinite(ask) and 0 < bid <= ask):
        raise ValueError("Invalid broker bid/ask")
    if not -5000 <= now_ms - stamp <= 30000:
        raise ValueError("Broker quote stale or unsupported clock offset")
    return {"symbol": SYMBOL, "bid": bid, "ask": ask, "tickAt": utc(stamp),
            "rawTickAt": utc(raw), "timestampOffset": offset}


def account_identity(account):
    mode = int(account.trade_mode)
    if mode not in (0, 2):
        raise ValueError("Unsupported MetaTrader account type")
    return {"login": str(account.login), "server": str(account.server), "tradeMode": mode}


def wallet_packet(account, identity):
    positions = mt5.positions_get()
    return {"action": "wallet", "account": identity,
            "wallet": dict(balance=float(account.balance), equity=float(account.equity),
                           margin=float(account.margin), freeMargin=float(account.margin_free),
                           profit=float(account.profit), currency=str(account.currency),
                           tradeMode=identity["tradeMode"], positions=len(positions) if positions is not None else None)}


def paired_credential():
    keyring.set_keyring(WinVaultKeyring())
    credential = keyring.get_password(SERVICE, USER)
    if credential:
        print("[OK] Existing pairing recovered from Windows Credential Manager", flush=True)
        return credential
    webbrowser.open(ORIGIN)
    code = getpass.getpass("Generate a pairing code in Treasury, then paste it here: ").strip()
    credential = post("/api/gold/device", {"action": "redeem", "code": code})["credential"]
    keyring.set_password(SERVICE, USER, credential)
    print("[OK] Pairing saved", flush=True)
    return credential


class BrokerController:
    def __init__(self, credential):
        self.credential = credential
        self.session = None
        self.lease = None
        self.pending_ack = None
        self.declined = set()
        self.adapter = ExecutionAdapter(mt5, str(Path(__file__).resolve().parent / "broker-orders.sqlite3"))

    def poll(self, identity):
        def call(action, **fields):
            return post("/api/gold/device", {"action": action, "account": identity, **fields}, self.credential)

        if self.session and self.session["account"] != identity:
            # Never transfer an authorization across accounts.
            self.session = None
            self.lease = None
            self.pending_ack = None
        if self.pending_ack:
            command_id, session_id, result = self.pending_ack
            call("execution-ack", sessionId=session_id, commandId=command_id, result=result)
            self.pending_ack = None
        now = int(time.time()*1000)
        ready = self.lease is not None and self.lease["expiresAt"] > now
        payload = {"sessionId": self.session["id"], "snapshot": self.adapter.snapshot(self.session), "localReady": ready} if self.session else {}
        response = call("execution-poll", **payload)
        self.session = response.get("session")
        if not self.session:
            self.lease = None
            return
        session = self.session
        if session["status"] == "requested" and session["id"] not in self.declined:
            mode = session["environment"].upper()
            print("\nBROKER EXECUTION REQUEST: " + mode + " / " + session["title"] + " / allocation USD " + str(session["capital"]), flush=True)
            print("This may send actual MT5 orders. Live mode uses real money. Stop-loss is not a guaranteed loss cap.", flush=True)
            confirmation = input("Type ARM " + mode + " to authorize for up to 8 hours, or press Enter to decline: ").strip()
            if confirmation != "ARM " + mode:
                self.declined.add(session["id"])
                self.lease = None
                return
            account = mt5.account_info()
            if not account or account_identity(account) != identity:
                self.declined.add(session["id"])
                return
            post("/api/gold/device", wallet_packet(account, identity), self.credential)
            armed = call("execution-arm", sessionId=session["id"], confirmation=confirmation).get("session")
            if armed and armed["status"] == "running" and armed.get("armedUntil"):
                self.session = armed
                self.lease = {"sessionId": armed["id"], "environment": armed["environment"], "expiresAt": int(armed["armedUntil"])}
            return
        command = response.get("command")
        if command:
            result = self.adapter.execute(session, command, self.lease)
            self.pending_ack = (command["id"], session["id"], result)
            call("execution-ack", sessionId=session["id"], commandId=command["id"], result=result)
            self.pending_ack = None
            print("[BROKER] " + result["status"] + " / " + command["action"], flush=True)
        if session["status"] in ("stopped", "attention"):
            self.lease = None


def run():
    print("SUEZ | TREASURY CONNECT - unified DEMO / LIVE feed; broker execution requires explicit authorization", flush=True)
    credential = paired_credential()
    broker = BrokerController(credential)
    last_wallet = -100.0
    last_identity = None
    last_quote = None
    last_status = None
    browser_opened = False

    def status(message):
        nonlocal last_status
        if message != last_status:
            print(message, flush=True)
            last_status = message

    while True:
        try:
            if not mt5.initialize(timeout=5000):
                raise RuntimeError("MT5 not available; open your broker terminal")
            account = mt5.account_info()
            terminal = mt5.terminal_info()
            if not account or not terminal or not terminal.connected:
                raise RuntimeError("MT5 disconnected")
            identity = account_identity(account)
            changed = identity != last_identity
            if changed or time.monotonic() - last_wallet >= 5:
                result = post("/api/gold/device", wallet_packet(account, identity), credential)
                if not result.get("ok"):
                    raise RuntimeError("Wallet synchronization not acknowledged")
                last_wallet = time.monotonic()
                last_identity = identity
                if changed:
                    last_quote = None
                    print("[OK] Wallet: " + identity["server"] + " / ending " + identity["login"][-4:], flush=True)
            # Poll even without a new tick so a stop/acknowledgement is not lost.
            broker.poll(identity)
            if not mt5.symbol_select(SYMBOL, True):
                status("[WAIT] Wallet online; XAUUSD unavailable in MT5")
                time.sleep(2)
                continue
            tick = mt5.symbol_info_tick(SYMBOL)
            if not tick:
                status("[WAIT] Wallet online; waiting for XAUUSD")
                time.sleep(1)
                continue
            try:
                packet = quote_packet(tick, identity["server"], int(time.time() * 1000))
            except ValueError:
                status("[WAIT] Wallet online; quote stale or clock unsupported. No synthetic quotes.")
                time.sleep(1)
                continue
            key = (identity["login"], identity["server"], identity["tradeMode"], packet["tickAt"])
            if key != last_quote:
                post("/api/gold/quote", {**packet, "account": identity}, credential)
                last_quote = key
                mode = "DEMO" if identity["tradeMode"] == 0 else "LIVE"
                status("[READY] " + mode + " wallet and XAUUSD submitted. Broker sessions require a separate local authorization.")
                if not browser_opened:
                    webbrowser.open(ORIGIN)
                    browser_opened = True
        except HTTPError as error:
            status("[WAIT] Treasury HTTP " + str(error.code) + "; check pairing, account and deployment")
            if error.code in (401, 403):
                time.sleep(5)
        except (RuntimeError, ValueError, URLError, TimeoutError, OSError) as error:
            status("[WAIT] " + (str(error) if isinstance(error, (RuntimeError, ValueError)) else type(error).__name__))
        time.sleep(1)


def main():
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.CreateMutexW.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    mutex = kernel.CreateMutexW(None, False, "Local\\SuezTreasuryConnect")
    if not mutex or ctypes.get_last_error() == 183:
        if mutex:
            kernel.CloseHandle(mutex)
        print("Treasury Connect is already running. Close the old app before starting this version.")
        return
    try:
        run()
    except KeyboardInterrupt:
        print("\nCompanion stopped. Check MT5 for any still-open broker positions.")
    finally:
        mt5.shutdown()
        kernel.CloseHandle(mutex)


if __name__ == "__main__":
    main()
'@ | Set-Content -Path $Launcher -Encoding UTF8
@'
"""MT5 execution adapter. No calls on import. Requires an explicit local session lease.
Never run an order in tests; inject an MT5 test double instead."""
import math
import time
import sqlite3
import json
from decimal import Decimal, ROUND_FLOOR
from datetime import datetime, timezone


class Rejected(Exception):
    pass


def number(value, name, positive=True):
    try:
        n = float(value)
    except (TypeError, ValueError):
        raise Rejected("Invalid " + name)
    if not math.isfinite(n) or (positive and n <= 0):
        raise Rejected("Invalid " + name)
    return n


def floor_volume(value, step):
    step = Decimal(str(step))
    if step <= 0:
        raise Rejected("Invalid broker volume step")
    return float((Decimal(str(value)) / step).to_integral_value(rounding=ROUND_FLOOR) * step)


class ExecutionAdapter:
    def __init__(self, mt5, journal_path):
        self.mt5 = mt5
        self.db = sqlite3.connect(journal_path)
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, result TEXT NOT NULL)")
        self.db.commit()

    def close(self):
        self.db.close()

    def check_account(self, session, lease, now_ms):
        if not lease or lease.get("sessionId") != session["id"] or lease.get("expiresAt", 0) <= now_ms:
            raise Rejected("Local execution consent missing or expired")
        if lease.get("environment") != session["environment"]:
            raise Rejected("Local account mode changed")
        account = self.mt5.account_info()
        terminal = self.mt5.terminal_info()
        if not account or not terminal or not terminal.connected:
            raise Rejected("MT5 disconnected")
        mode = 0 if session["environment"] == "demo" else 2
        if int(account.trade_mode) != mode or str(account.login) != str(session["account"]["login"]) or str(account.server) != session["account"]["server"]:
            raise Rejected("Broker account mismatch")
        if account.currency != "USD":
            raise Rejected("Only USD accounts supported in initial release")
        if not getattr(account, "trade_allowed", False) or not getattr(account, "trade_expert", False) or not getattr(terminal, "trade_allowed", False):
            raise Rejected("Broker or terminal automatic trading disabled")
        return account

    def snapshot(self, session):
        account = self.mt5.account_info()
        terminal = self.mt5.terminal_info()
        expected_mode = 0 if session["environment"] == "demo" else 2
        if not terminal or not terminal.connected or not account or int(account.trade_mode) != expected_mode or str(account.login) != str(session["account"]["login"]) or str(account.server) != session["account"]["server"]:
            return {"reconciled": False}
        positions = self.mt5.positions_get(symbol="XAUUSD")
        if positions is None:
            return {"reconciled": False}
        magic = int(session["magic"])
        owned = [p for p in positions if int(p.magic) == magic]
        if len(owned) > 1:
            return {"reconciled": False}
        since = datetime.fromtimestamp(session["startedAt"] / 1000, timezone.utc)
        deals = self.mt5.history_deals_get(since, datetime.now(timezone.utc))
        if deals is None:
            return {"reconciled": False}
        symbol_deals = [d for d in deals if d.symbol == "XAUUSD"]
        ids = {int(d.position_id) for d in symbol_deals if int(d.magic) == magic}
        matched = [d for d in symbol_deals if int(d.position_id) in ids]
        realized = sum(float(d.profit) + float(d.commission) + float(d.swap) + float(getattr(d, "fee", 0)) for d in matched)
        exits = [int(d.time_msc) for d in matched if int(d.entry) in (1, 2, 3)]
        p = owned[0] if owned else None
        position = {"ticket": str(p.ticket), "side": "long" if int(p.type) == self.mt5.POSITION_TYPE_BUY else "short", "volume": float(p.volume)} if p else None
        return {"reconciled": True, "position": position, "externalExposure": len(positions) > len(owned), "realized": realized,
                "unrealized": float(p.profit) + float(p.swap) if p else 0, "lastExit": max(exits, default=0)}

    def request(self, session, command, lease, now_ms):
        mt5 = self.mt5
        account = self.check_account(session, lease, now_ms)
        if command["sessionId"] != session["id"] or command["expiresAt"] <= now_ms:
            raise Rejected("Expired or wrong session command")
        symbol = "XAUUSD"
        if not mt5.symbol_select(symbol, True):
            raise Rejected("XAUUSD unavailable")
        info = mt5.symbol_info(symbol)
        tick = mt5.symbol_info_tick(symbol)
        positions = mt5.positions_get(symbol=symbol)
        if not info or not tick or positions is None:
            raise Rejected("Broker data unavailable")
        raw = int(tick.time_msc or int(tick.time) * 1000)
        offset = 7200000 if account.server == "MetaQuotes-Demo" and abs(raw-now_ms-7200000) <= 5000 else 0
        if not -5000 <= now_ms-(raw-offset) <= 10000:
            raise Rejected("Broker tick stale")
        bid, ask = number(tick.bid, "bid"), number(tick.ask, "ask")
        if ask < bid:
            raise Rejected("Invalid spread")
        magic = int(session["magic"])
        if magic <= 0 or magic >= 2**53:
            raise Rejected("Invalid execution identity")
        payload = command["payload"]
        slippage = number(payload["maxSlippageUsd"], "slippage", positive=False)
        if not 0 <= slippage <= 20:
            raise Rejected("Invalid slippage")
        point = number(info.point, "point")
        digits = int(info.digits)
        request = dict(action=mt5.TRADE_ACTION_DEAL, symbol=symbol, magic=magic,
                       deviation=max(0, int(slippage / point)), type_time=mt5.ORDER_TIME_GTC,
                       comment="TR-" + command["id"].replace("-", "")[:24])
        filling = int(info.filling_mode)
        if filling & 1:
            request["type_filling"] = mt5.ORDER_FILLING_FOK
        elif filling & 2:
            request["type_filling"] = mt5.ORDER_FILLING_IOC
        else:
            # Do not guess unsupported filling modes.
            raise Rejected("No supported FOK/IOC filling policy")
        if command["action"] == "close":
            own = [p for p in positions if str(p.ticket) == str(payload["ticket"]) and int(p.magic) == magic]
            if len(own) != 1:
                raise Rejected("Position missing or not owned by this session")
            p = own[0]
            is_buy = int(p.type) == mt5.POSITION_TYPE_BUY
            request.update(position=int(p.ticket), volume=number(p.volume,"position volume"),
                           type=mt5.ORDER_TYPE_SELL if is_buy else mt5.ORDER_TYPE_BUY, price=bid if is_buy else ask)
            return request
        if command["action"] != "open" or positions:
            raise Rejected("Only one isolated XAUUSD position is permitted")
        if payload["side"] not in ("long", "short"):
            raise Rejected("Invalid direction")
        spread_limit = number(payload["maxSpreadUsd"], "spread limit")
        if ask-bid > spread_limit:
            raise Rejected("Spread exceeds strategy limit")
        long = payload["side"] == "long"
        direction = mt5.ORDER_TYPE_BUY if long else mt5.ORDER_TYPE_SELL
        entry = ask if long else bid
        signal = number(payload["signalPrice"], "signal price")
        if abs(entry-signal) > slippage:
            raise Rejected("Price moved beyond signal slippage")
        stop_distance = number(payload["stopDistance"], "stop")
        target_distance = number(payload["targetDistance"], "target")
        if max(stop_distance, target_distance) > 1000:
            raise Rejected("Invalid protection distances")
        sl = round(entry-stop_distance if long else entry+stop_distance, digits)
        tp = round(entry+target_distance if long else entry-target_distance, digits)
        min_distance = max(int(info.trade_stops_level), int(info.trade_freeze_level))*point
        if (long and (bid-sl < min_distance or tp-ask < min_distance)) or (not long and (sl-ask < min_distance or bid-tp < min_distance)):
            raise Rejected("Stop/target violate broker distance")
        risk_per_lot = mt5.order_calc_profit(direction, symbol, 1.0, entry, sl)
        margin_per_lot = mt5.order_calc_margin(direction, symbol, 1.0, entry)
        if risk_per_lot is None or risk_per_lot >= 0 or margin_per_lot is None or margin_per_lot <= 0:
            raise Rejected("Broker risk/margin unavailable")
        adverse = entry+slippage if long else entry-slippage
        worst = mt5.order_calc_profit(direction, symbol, 1.0, adverse, sl)
        if worst is None or worst >= 0:
            raise Rejected("Broker adverse risk unavailable")
        risk = min(number(payload["riskBudget"], "risk budget"), number(session["capital"], "capital")*0.05)
        margin = min(number(payload["marginBudget"], "margin budget"), number(session["capital"], "capital"), number(account.margin_free, "free margin"))
        volume = floor_volume(min(risk/max(abs(risk_per_lot),abs(worst)),margin/margin_per_lot,number(payload["maxLots"],"lot cap"),number(info.volume_max,"broker lot cap")),number(info.volume_step,"volume step"))
        if volume < number(info.volume_min,"minimum lot"):
            raise Rejected("Broker minimum lot exceeds the selected capital/risk")
        request.update(type=direction, volume=volume, price=entry, sl=sl, tp=tp)
        return request

    def execute(self, session, command, lease, now_ms=None):
        now_ms = int(time.time()*1000) if now_ms is None else now_ms
        command_id = command["id"]
        old = self.db.execute("SELECT result FROM orders WHERE id=?", (command_id,)).fetchone()
        if old:
            return json.loads(old[0])
        def store(result):
            self.db.execute("INSERT INTO orders(id,result) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET result=excluded.result",(command_id,json.dumps(result)))
            self.db.commit()
            return result
        try:
            req = self.request(session,command,lease,now_ms)
            checked = self.mt5.order_check(req)
            if not checked or int(checked.retcode) != 0:
                raise Rejected("Broker order_check rejected")
        except (Rejected,KeyError,TypeError,ValueError) as e:
            return store({"status":"rejected","reason":str(e)[:200]})
        # Persist the unknown outcome BEFORE order_send. A crash or timeout is
        # never retried automatically; an operator must reconcile broker history.
        store({"status":"uncertain","reason":"Order submission outcome requires reconciliation"})
        try:
            result = self.mt5.order_send(req)
            if result is None:
                return {"status":"uncertain","reason":"No broker acknowledgement"}
            code = int(result.retcode)
            if code == self.mt5.TRADE_RETCODE_DONE:
                return store({"status":"succeeded","retcode":code,"order":str(result.order),"deal":str(result.deal),"volume":float(result.volume),"price":float(result.price)})
            return store({"status":"uncertain","retcode":code,"reason":"Non-final broker result; reconcile before continuing"})
        except Exception:
            return {"status":"uncertain","reason":"Broker submission interrupted; do not retry"}
'@ | Set-Content -Path (Join-Path $App "mt5_execution.py") -Encoding UTF8
$Shell = New-Object -ComObject WScript.Shell
$Shortcut = $Shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "Treasury Connect.lnk"))
$Shortcut.TargetPath = $Venv
$Shortcut.Arguments = '-u "' + $Launcher + '"'
$Shortcut.WorkingDirectory = $App
$Shortcut.Save()
Write-Host "Close any old Treasury wallet/quote processes. Keep MetaTrader open."
if ((Read-Host "Allow Treasury website to open the installed connector? [y/N]") -eq "y") {
    $k = "HKCU:\Software\Classes\treasury-connect"
    New-Item -Path $k -Force | Out-Null
    Set-Item -Path $k -Value "URL: Treasury Connect"
    New-ItemProperty -Path $k -Name "URL Protocol" -Value "" -PropertyType String -Force | Out-Null
    New-Item -Path ($k + "\shell\open\command") -Force | Out-Null
    Set-Item -Path ($k + "\shell\open\command") -Value ('"{0}" -u "{1}"' -f $Venv,$Launcher)
}
Write-Host "Starting Treasury Connect. Broker orders require server authorization and explicit local consent."
& $Venv -u $Launcher
