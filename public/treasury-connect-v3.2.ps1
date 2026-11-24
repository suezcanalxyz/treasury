# Treasury Connect v3.2 - Windows x64. Run as your normal Windows user.
$ErrorActionPreference = "Stop"
Write-Host "TREASURY CONNECT | Setup" -ForegroundColor Cyan
if ($env:OS -ne "Windows_NT" -or -not [Environment]::Is64BitOperatingSystem -or $env:PROCESSOR_ARCHITECTURE -ne "AMD64") { throw "Windows x64 PowerShell required. macOS and Linux are not supported." }
Write-Host "[1/5] Windows x64 verified"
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
& $Venv -m pip install --only-binary=:all: "MetaTrader5==5.0.6231" "keyring==25.7.0"
if ($LASTEXITCODE -ne 0) { throw "Dependencies failed" }
& $Venv -c "import MetaTrader5, keyring; from keyring.backends.Windows import WinVaultKeyring"
if ($LASTEXITCODE -ne 0) { throw "Dependency import check failed" }
Write-Host "[4/5] Installing Treasury Connect"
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
    webbrowser.open(ORIGIN + "/#mt5-connect")
    print("[PAIR] Open Wallet in Treasury, generate the one-time code, and paste it here.", flush=True)
    while True:
        code = getpass.getpass("Pairing code (hidden): ").strip()
        if not code:
            print("[WAIT] Generate a code in your signed-in browser.", flush=True)
            continue
        try:
            credential = post("/api/gold/device", {"action": "redeem", "code": code})["credential"]
            keyring.set_password(SERVICE, USER, credential)
            print("[OK] Pairing saved in Windows Credential Manager", flush=True)
            return credential
        except HTTPError as error:
            if error.code not in (400, 401, 403, 409, 422):
                raise
            print("[WAIT] Code invalid or expired. Generate a new one.", flush=True)
        except (URLError, TimeoutError):
            print("[WAIT] Network unavailable. Retry when connected.", flush=True)


def history_batches(identity):
    # MT5 provides historical OHLC (bid), not historical executable bid/ask pairs.
    # Do not apply today's clock offset retrospectively across daylight-saving changes.
    end = datetime.now(timezone.utc)
    for resolution, frame, days, step in (("H1", mt5.TIMEFRAME_H1, 93, 3600), ("M1", mt5.TIMEFRAME_M1, 1, 60)):
        rates = mt5.copy_rates_range(SYMBOL, frame, end-timedelta(days=days), end)
        if rates is None:
            continue
        rows = [[int(r["time"])*1000, float(r["open"]), float(r["high"]), float(r["low"]), float(r["close"])]
                for r in rates if int(r["time"])+step <= int(end.timestamp())]
        for start in range(0, len(rows), 250):
            yield {"account": identity, "resolution": resolution, "bars": rows[start:start+250]}


def run():
    print("SUEZ | TREASURY CONNECT - unified DEMO / LIVE feed (read-only)", flush=True)
    print("[CHECK] Looking for your existing MetaTrader 5 terminal...", flush=True)
    while True:
        if mt5.initialize(timeout=5000):
            account, terminal = mt5.account_info(), mt5.terminal_info()
            if account and terminal and terminal.connected:
                try:
                    identity = account_identity(account)
                    print("[OK] MetaTrader detected: " + identity["server"] + " / ending " + identity["login"][-4:], flush=True)
                    break
                except ValueError as error:
                    print("[WAIT] " + str(error), flush=True)
        print("[WAIT] Install MT5 from your broker if missing, then open it and sign in. Press Enter to retry.", flush=True)
        input()
    credential = paired_credential()
    last_wallet = -100.0
    last_identity = None
    last_quote = None
    last_status = None
    browser_opened = False
    history_queue = None
    next_history = 0.0
    history_refresh = 0.0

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
                    history_queue = None
                    history_refresh = 0.0
                    print("[OK] Wallet: " + identity["server"] + " / ending " + identity["login"][-4:], flush=True)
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
                status("[READY] " + mode + " wallet and XAUUSD submitted. Broker orders are not enabled by this launcher.")
                if not browser_opened:
                    browser_opened = True
            # Bounded historical upload, interleaved with fresh wallet and quote traffic.
            if time.monotonic() >= next_history:
                next_history = time.monotonic() + 5
                try:
                    if history_queue is None and time.monotonic() >= history_refresh:
                        history_queue = history_batches(identity)
                    if history_queue is not None:
                        batch = next(history_queue, None)
                        if batch is None:
                            history_queue = None
                            history_refresh = time.monotonic() + 3600
                        else:
                            current = mt5.account_info()
                            if not current or account_identity(current) != identity:
                                history_queue = None
                            else:
                                result = post("/api/gold/history", batch, credential)
                                print("[HISTORY] " + batch["resolution"] + " / " + str(result.get("count", 0)) + " candles", flush=True)
                except (HTTPError, URLError, TimeoutError, OSError, ValueError):
                    history_queue = None
                    history_refresh = time.monotonic() + 60
                    print("[HISTORY] Archive sync deferred; live feed continues", flush=True)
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
        print("Treasury Connect is already running. No second feed started.")
        return
    try:
        run()
    except KeyboardInterrupt:
        print("\nCompanion stopped. No broker orders were sent.")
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
Write-Host "Close any old Treasury companion before updating. Keep MetaTrader open."
if ((Read-Host "Allow the Treasury website to open the installed connector? [Y/n]") -notmatch "^[nN]") {
    $k = "HKCU:\Software\Classes\treasury-connect"
    New-Item -Path $k -Force | Out-Null
    Set-Item -Path $k -Value "URL: Treasury Connect"
    New-ItemProperty -Path $k -Name "URL Protocol" -Value "" -PropertyType String -Force | Out-Null
    New-Item -Path ($k + "\shell\open\command") -Force | Out-Null
    Set-Item -Path ($k + "\shell\open\command") -Value ('"{0}" -u "{1}"' -f $Venv,$Launcher)
}
Write-Host "[5/5] Starting Treasury Connect. Existing pairing is reused. DEMO/LIVE detected automatically. No broker orders."
& $Venv -u $Launcher
