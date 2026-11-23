"""Publish prices from an existing local MT5 session without placing orders."""
import json
import os
import time
from datetime import datetime, timezone
from urllib.error import URLError
from urllib.request import Request, urlopen

import MetaTrader5 as mt5

URL = "https://treasury.suezcanal.xyz/api/gold/quote"
SYMBOL = os.environ.get("TREASURY_GOLD_SYMBOL", "XAUUSD")
KEY = os.environ["TREASURY_QUOTE_KEY"]

while True:
    try:
        if not mt5.initialize():
            raise RuntimeError("MetaTrader connection unavailable")
        tick = mt5.symbol_info_tick(SYMBOL)
        if not tick:
            raise RuntimeError("Select the broker's Gold symbol in MetaTrader")
        data = json.dumps({
            "symbol": SYMBOL,
            "bid": tick.bid,
            "ask": tick.ask,
            "tickAt": datetime.fromtimestamp(tick.time, timezone.utc).isoformat(),
        }).encode()
        request = Request(URL, data=data, headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + KEY,
        })
        with urlopen(request, timeout=8):
            pass
    except (URLError, RuntimeError) as error:
        print(type(error).__name__, flush=True)
    finally:
        mt5.shutdown()
    time.sleep(15)
