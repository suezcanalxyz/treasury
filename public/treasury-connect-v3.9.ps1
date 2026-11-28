# Treasury Connect v3.7 - Windows x64. Run as your normal Windows user.
param([switch]$InstallOnly)
$ErrorActionPreference = "Stop"
Write-Host "TREASURY CONNECT | Setup" -ForegroundColor Cyan
if ($env:OS -ne "Windows_NT" -or -not [Environment]::Is64BitOperatingSystem -or $env:PROCESSOR_ARCHITECTURE -ne "AMD64") { throw "Windows x64 PowerShell required. macOS and Linux are not supported." }
Write-Host "[1/5] Windows x64 verified"
Write-Host "تمّ التثبّت من Windows x64."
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
Write-Host "[2/5] Checking Python 3.12"
Write-Host "نتثبّتوا من Python 3.12."
if (-not $Python) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "Install Python 3.12 x64 from python.org and retry" }
    & winget install --id Python.Python.3.12 --exact --scope user --architecture x64 --source winget --accept-source-agreements --accept-package-agreements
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
Write-Host "[3/5] Installing dependencies"
Write-Host "نثبّتوا البرامج اللازمة."
& $Venv -m pip install --only-binary=:all: "MetaTrader5==5.0.6231" "keyring==25.7.0"
if ($LASTEXITCODE -ne 0) { throw "Dependencies failed" }
& $Venv -c "import MetaTrader5, keyring; from keyring.backends.Windows import WinVaultKeyring"
if ($LASTEXITCODE -ne 0) { throw "Dependency import check failed" }
Write-Host "[4/5] Installing Treasury Connect"
Write-Host "نثبّتوا Treasury Connect."
$Launcher = Join-Path $App "mt5_start.py"
@'
"""Single MT5 demo/live companion. Read-only broker access; paper execution is server-side."""
import ctypes
from ctypes import wintypes
from datetime import datetime, timezone, timedelta
import getpass
import json
import math
import time
import sys
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import webbrowser

import MetaTrader5 as mt5
import keyring
from keyring.backends.Windows import WinVaultKeyring

ORIGIN = "https://treasury.suezcanal.xyz"
SERVICE = "Suez Treasury MT5"
USER = "paired-device"
SYMBOL = "XAUUSD"

# Bilingual terminal messages. Account identifiers and numerical values are unchanged.
TERMINAL_TEXT = {
    "[OK] Existing pairing recovered from Windows Credential Manager": "[OK] رجعنا ربط الجهاز المحفوظ في Windows.",
    "[PAIR] Open Wallet in Treasury, generate the one-time code, and paste it here.": "[PAIR] افتح المحفظة في Treasury، اضغط ربط الجهاز وحطّ الكود هنا.",
    "[WAIT] Generate a code in your signed-in browser.": "[WAIT] حضّر كود من المتصفّح اللي داخل بيه.",
    "[OK] Pairing saved in Windows Credential Manager": "[OK] الربط تسجّل في Windows Credential Manager.",
    "[WAIT] Code invalid or expired. Generate a new one.": "[WAIT] الكود غالط ولا انتهى. حضّر كود جديد.",
    "[WAIT] Network unavailable. Retry when connected.": "[WAIT] الإنترنت موش متاح. عاود كي يرجع.",
    "SUEZ | TREASURY CONNECT - unified DEMO / LIVE feed (read-only)": "Treasury Connect | تجريبي وحقيقي · قراءة فقط، من غير أوامر.",
    "[CHECK] Looking for your existing MetaTrader 5 terminal...": "[CHECK] نلوجوا على MetaTrader 5...",
    "[WAIT] Install MT5 from your broker if missing, then open it and sign in. Press Enter to retry.": "[WAIT] ثبّت MT5 من الوسيط إذا موش موجود، افتحه وادخل لحسابك. اضغط Enter باش تعاود.",
    "[WAIT] Wallet online; XAUUSD unavailable in MT5": "[WAIT] المحفظة مربوطة؛ XAUUSD موش موجود في MT5.",
    "[WAIT] Wallet online; waiting for XAUUSD": "[WAIT] المحفظة مربوطة؛ نستنّاو سعر الذهب.",
    "[WAIT] Wallet online; quote stale or clock unsupported. No synthetic quotes.": "[WAIT] السعر قديم ولا التوقيت موش مدعوم. ما نستعملوش أسعار مصطنعة.",
    "[HISTORY] Archive sync deferred; live feed continues": "[HISTORY] استيراد التاريخ تأجّل؛ الأسعار المباشرة تواصل.",
    "Treasury Connect is already running. No second feed started.": "البرنامج يخدم توّة. ما شغّلناش نسخة ثانية.",
    "\nCompanion stopped. No broker orders were sent.": "البرنامج توقّف. ما تبعث حتى أمر للوسيط."
}


def say(message, **kwargs):
    print(message, **kwargs)
    translation = TERMINAL_TEXT.get(message)
    if translation:
        print(translation, flush=True)
    elif message.startswith("[READY]"):
        print("[READY] المحفظة والأسعار جاهزين. ما فماش أوامر حقيقية.", flush=True)
    elif message.startswith("[OK] Wallet:") or message.startswith("[OK] MetaTrader detected:"):
        print("[OK] الحساب مربوط.", flush=True)
    elif message.startswith("[HISTORY]"):
        print("[HISTORY] استيراد الشموع التاريخية.", flush=True)
    elif message.startswith("[WAIT]"):
        print("[WAIT] نستنّاو الاتصال والمعطيات. راجع الرسالة الفوق.", flush=True)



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
    if server == "MetaQuotes-Demo" and -5000 <= now_ms - (raw - 7200000) <= 30000:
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
        say("[OK] Existing pairing recovered from Windows Credential Manager", flush=True)
        return credential
    webbrowser.open(ORIGIN + "/api/workspace?account=1#device-pair")
    say("[PAIR] Open Wallet in Treasury, generate the one-time code, and paste it here.", flush=True)
    while True:
        try:
            from tkinter import Tk, TclError, simpledialog
            window = Tk()
            window.withdraw()
        except ImportError:
            code = getpass.getpass("Paste the Treasury device code: ")
        except TclError:
            code = getpass.getpass("Paste the Treasury device code: ")
        else:
            try:
                code = simpledialog.askstring("Pair this PC", "Copy the device code in Treasury, then paste it here (Ctrl+V).", parent=window, show="*")
            finally:
                window.destroy()
            if code is None:
                raise SystemExit(0)
        code = code.strip()
        if not code:
            say("[WAIT] Generate a code in your signed-in browser.", flush=True)
            continue
        try:
            credential = post("/api/gold/device", {"action": "redeem", "code": code})["credential"]
            keyring.set_password(SERVICE, USER, credential)
            say("[OK] Pairing saved in Windows Credential Manager", flush=True)
            return credential
        except HTTPError as error:
            if error.code not in (400, 401, 403, 409, 422):
                raise
            say("[WAIT] Code invalid or expired. Generate a new one.", flush=True)
        except (URLError, TimeoutError):
            say("[WAIT] Network unavailable. Retry when connected.", flush=True)


def history_batches(identity, mode, offset):
    # Recent repair, startup warmup and deep archival are independent queues.
    # Never substitute OHLC for executable bid/ask or generate missing candles.
    end = datetime.now(timezone.utc) + timedelta(seconds=offset)
    requests = {
        "recent": [("M1", mt5.TIMEFRAME_M1, 120, 60), ("M15", mt5.TIMEFRAME_M15, 16, 900), ("H1", mt5.TIMEFRAME_H1, 4, 3600)],
        "bootstrap": [("M1", mt5.TIMEFRAME_M1, 1200, 60), ("M15", mt5.TIMEFRAME_M15, 160, 900), ("H1", mt5.TIMEFRAME_H1, 480, 3600)],
        "deep": [("M1", mt5.TIMEFRAME_M1, 10080, 60), ("M15", mt5.TIMEFRAME_M15, 2880, 900), ("H1", mt5.TIMEFRAME_H1, 2232, 3600)]
    }[mode]
    for resolution, frame, count, step in requests:
        rates = mt5.copy_rates_from_pos(SYMBOL, frame, 1, count)
        # Refresh the chart cache and preserve older genuine bars rather than replacing them.
        recent = mt5.copy_rates_range(SYMBOL, frame, end-timedelta(seconds=step*min(count,120)), end)
        merged = {}
        for series in (rates,recent):
            if series is None:
                continue
            for r in series:
                t = int(r["time"])
                if int(end.timestamp())-94*86400 <= t and t+step <= int(end.timestamp()):
                    merged[t]=[t*1000,float(r["open"]),float(r["high"]),float(r["low"]),float(r["close"])]
        rows=[merged[t] for t in sorted(merged)][-count:]
        if not rows:
            say("[HISTORY] "+resolution+" unavailable; retrying",flush=True)
            continue
        # Prioritize recent closed candles before older archive batches.
        for stop in range(len(rows),0,-250):
            yield {"account":identity,"resolution":resolution,"bars":rows[max(0,stop-250):stop]}


def run():
    say("SUEZ | TREASURY CONNECT - unified DEMO / LIVE feed (read-only)", flush=True)
    say("[CHECK] Looking for your existing MetaTrader 5 terminal...", flush=True)
    while True:
        if mt5.initialize(timeout=5000):
            account, terminal = mt5.account_info(), mt5.terminal_info()
            if account and terminal and terminal.connected:
                try:
                    identity = account_identity(account)
                    say("[OK] MetaTrader detected: " + identity["server"] + " / ending " + identity["login"][-4:], flush=True)
                    break
                except ValueError as error:
                    say("[WAIT] " + str(error), flush=True)
        say("[WAIT] MT5 connection: " + str(mt5.last_error()) + ". Open your broker terminal and sign in; retrying in 5 seconds.", flush=True)
        time.sleep(5)
    credential = paired_credential()
    last_wallet = -100.0
    last_identity = None
    last_quote = None
    last_status = None
    browser_opened = False
    recent_queue = None
    bootstrap_queue = None
    deep_queue = None
    next_history = 0.0
    recent_refresh = 0.0
    bootstrap_refresh = 0.0
    next_silver = 0.0
    deep_refresh = 0.0

    def status(message):
        nonlocal last_status
        if message != last_status:
            say(message, flush=True)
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
                    recent_queue = bootstrap_queue = deep_queue = None
                    recent_refresh = bootstrap_refresh = next_silver = deep_refresh = 0.0
                    say("[OK] Wallet: " + identity["server"] + " / ending " + identity["login"][-4:], flush=True)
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
                packet = None
                status("[WAIT] Wallet online; quote stale or clock unsupported. No synthetic quotes.")
            if packet is not None:
                key = (identity["login"], identity["server"], identity["tradeMode"], packet["tickAt"])
                if key != last_quote:
                    post("/api/gold/quote", {**packet, "account": identity}, credential)
                    last_quote = key
                    mode = "DEMO" if identity["tradeMode"] == 0 else "LIVE"
                    status("[READY] " + mode + " wallet and XAUUSD submitted. Broker orders are not enabled by this launcher.")
                    if not browser_opened:
                        browser_opened = True
            # Optional read-only silver source, independent of deep-history queue.
            if identity["tradeMode"] == 0 and packet and time.monotonic() >= next_silver:
                next_silver = time.monotonic() + 30
                try:
                    if mt5.symbol_select("XAGUSD", True):
                        end = datetime.now(timezone.utc) + timedelta(seconds=packet["timestampOffset"])
                        rates = mt5.copy_rates_range("XAGUSD", mt5.TIMEFRAME_M15, end-timedelta(hours=12), end)
                        cached = mt5.copy_rates_from_pos("XAGUSD", mt5.TIMEFRAME_M15, 1, 48)
                        merged = {}
                        for series in (cached,rates):
                            if series is not None:
                                for r in series:
                                    t=int(r["time"])
                                    if int(end.timestamp())-43200<=t and t+900<=int(end.timestamp()):
                                        merged[t]=[t*1000,float(r["open"]),float(r["high"]),float(r["low"]),float(r["close"])]
                        rows=[merged[t] for t in sorted(merged)]
                        if rows:
                            aux = {"account":identity,"symbol":"XAGUSD","resolution":"M15","bars":rows[-48:]}
                            if packet["timestampOffset"] == 7200: aux["clockProof"] = packet
                            post("/api/gold/history",aux,credential)
                except (HTTPError,URLError,TimeoutError,OSError,ValueError):
                    say("[HISTORY] XAGUSD unavailable; gold feed continues",flush=True)
            # One bounded archive upload per iteration; live quote/heartbeat always run first.
            if packet is not None and time.monotonic() >= next_history:
                now = time.monotonic()
                next_history = now + 2
                try:
                    if recent_queue is None and now >= recent_refresh:
                        recent_queue = history_batches(identity,"recent",packet["timestampOffset"])
                        recent_refresh = now + 30
                    if bootstrap_queue is None and now >= bootstrap_refresh:
                        bootstrap_queue = history_batches(identity,"bootstrap",packet["timestampOffset"])
                        bootstrap_refresh = now + 600
                    batch = None
                    if recent_queue is not None:
                        batch = next(recent_queue,None)
                        if batch is None: recent_queue = None
                    if batch is None and bootstrap_queue is not None:
                        batch = next(bootstrap_queue,None)
                        if batch is None: bootstrap_queue = None
                    if batch is None and bootstrap_queue is None:
                        if deep_queue is None and now >= deep_refresh:
                            deep_queue = history_batches(identity,"deep",packet["timestampOffset"])
                            deep_refresh = now + 21600
                        if deep_queue is not None:
                            batch = next(deep_queue,None)
                            if batch is None: deep_queue = None
                    if batch is not None:
                        current = mt5.account_info()
                        if not current or account_identity(current) != identity:
                            recent_queue = bootstrap_queue = deep_queue = None
                        else:
                            if packet["timestampOffset"] == 7200: batch["clockProof"] = packet
                            step = {"M1":60,"M15":900,"H1":3600}[batch["resolution"]]
                            cutoff = int(time.time()*1000) + packet["timestampOffset"]*1000
                            batch["bars"] = [b for b in batch["bars"] if b[0]+step*1000<=cutoff]
                            if batch["bars"]:
                                result = post("/api/gold/history",batch,credential)
                                say("[HISTORY] "+batch["resolution"]+" / new "+str(result.get("inserted",0))+" / identical "+str(result.get("duplicates",0))+" / conflicts quarantined "+str(result.get("conflicts",0)),flush=True)
                except (HTTPError,URLError,TimeoutError,OSError,ValueError) as error:
                    recent_queue = bootstrap_queue = deep_queue = None
                    recent_refresh = time.monotonic()+5
                    bootstrap_refresh = time.monotonic()+30
                    deep_refresh = time.monotonic()+600
                    say("[HISTORY] Archive retry; live feed continues: "+type(error).__name__,flush=True)
        except HTTPError as error:
            status("[WAIT] Treasury HTTP " + str(error.code) + "; check pairing, account and deployment")
            if error.code in (401, 403):
                time.sleep(5)
        except (RuntimeError, ValueError, URLError, TimeoutError, OSError) as error:
            status("[WAIT] " + (str(error) if isinstance(error, (RuntimeError, ValueError)) else type(error).__name__))
        time.sleep(1)


def main():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, OSError):
            pass
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.CreateMutexW.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    mutex = kernel.CreateMutexW(None, False, "Local\\SuezTreasuryConnect")
    if not mutex or ctypes.get_last_error() == 183:
        if mutex:
            kernel.CloseHandle(mutex)
        say("Treasury Connect is already running. No second feed started.")
        return
    try:
        run()
    except KeyboardInterrupt:
        say("\nCompanion stopped. No broker orders were sent.")
    finally:
        mt5.shutdown()
        kernel.CloseHandle(mutex)


if __name__ == "__main__":
    main()
'@ | Set-Content -Path $Launcher -Encoding UTF8
$Shell = New-Object -ComObject WScript.Shell
$Shortcut = $Shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "Treasury Connect.lnk"))
$Shortcut.TargetPath = $Venv
$Shortcut.Arguments = '-u "' + $Launcher + '"'
$Shortcut.WorkingDirectory = $App
$Shortcut.Save()
Write-Host "Single connector: keep only this Treasury terminal and MetaTrader open. Existing pairing is reused."
Write-Host "سكّر نسخة Treasury القديمة قبل التحديث. خلّي MetaTrader محلول."
Write-Host "[5/5] Starting Treasury Connect. Existing pairing is reused. DEMO/LIVE detected automatically. No broker orders."
Write-Host "نشغّلوا Treasury Connect. الربط القديم يبقى. نوع الحساب يتعرّف آلياً. من غير أوامر للوسيط."
if($InstallOnly){Write-Host '[OK] Treasury Connect installed. Launch separately after setup.';return}
& $Venv -u $Launcher
