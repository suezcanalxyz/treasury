import fetch from "node-fetch";
import config from "../config.js";
import { log } from "../logger.js";

const PRICE_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd";

export class SolPriceTracker {
  constructor() {
    this.priceUsd = config.signal.solPriceUsd ?? 137;
    this.timer = null;
    this.intervalMs = config.signal.solPriceUpdateIntervalMs ?? 60_000;
  }

  get currentPrice() {
    return this.priceUsd;
  }

  start() {
    this.stop();
    void this.refresh().catch((error) =>
      log("solprice.error", { error: error.message }),
    );
    this.timer = setInterval(() => {
      void this.refresh().catch((error) =>
        log("solprice.error", { error: error.message }),
      );
    }, this.intervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async refresh() {
    const rsp = await fetch(PRICE_URL, {
      headers: { Accept: "application/json" },
    });
    if (!rsp.ok) {
      throw new Error(`solprice ${rsp.status}`);
    }
    const payload = await rsp.json();
    const price = payload?.solana?.usd;
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error("solprice.invalid");
    }
    this.priceUsd = price;
    log("solprice.update", { priceUsd: price });
    return price;
  }
}
