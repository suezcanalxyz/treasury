"""Backward-compatible entrypoint for the reliable MT5 broker stream worker.

Prefer: python gold/mt5_feed_worker.py
This launcher never sends trading orders.
"""
from mt5_feed_worker import run

if __name__ == "__main__":
    run()
