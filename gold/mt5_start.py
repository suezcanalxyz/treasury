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
