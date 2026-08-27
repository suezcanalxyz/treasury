import fetch from "node-fetch";
import { Connection } from "@solana/web3.js";
import config from "../config.js";
import { log } from "../logger.js";

const buildConnection = (url) => {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed.startsWith("http")) return null;
  return new Connection(trimmed, { commitment: "confirmed" });
};

export class PumpPortalTrader {
  constructor(wallet) {
    this.wallet = wallet;
    this.primary = buildConnection(config.rpc.helius);
    this.secondary = buildConnection(config.rpc.quicknode);
    if (!this.primary) {
      throw new Error("missing primary RPC url");
    }
    if (!config.pumpPortal.apiKey) {
      throw new Error("missing PumpPortal Lightning API key");
    }
    this.apiKey = config.pumpPortal.apiKey;
    this.tradeUrl = config.pumpPortal.tradeApiUrl;
    this.totalFeesPaid = 0;
  }

  async executeTrade(mint, amountSol, side, options = {}) {
    const isLocal = this.tradeUrl.includes("trade-local");
    const requestUrl = isLocal
      ? this.tradeUrl
      : `${this.tradeUrl}?api-key=${encodeURIComponent(this.apiKey)}`;

    const amount =
      side === "sell" ? options.tokenAmount : amountSol;
    if (side === "sell" && (amount === undefined || amount === null)) {
      throw new Error("missing tokenAmount for sell");
    }
    const denominatedInSol =
      side === "sell" ? "false" : config.tradingEndpoint.denominatedInSol;

    const basePayload = {
      ...(isLocal ? { publicKey: this.wallet?.getPublicKey?.() ?? null } : {}),
      action: side,
      mint,
      amount,
      denominatedInSol,
      slippage: config.tradingEndpoint.slippagePct,
      priorityFee: config.tradingEndpoint.priorityFee,
      skipPreflight: config.tradingEndpoint.skipPreflight,
      jitoOnly: config.tradingEndpoint.jitoOnly,
    };
    log("trade.build", {
      mint,
      side,
      amount,
      amountSol,
      denominatedInSol,
    });
    const pools = config.tradingEndpoint.poolList;
    let response;
    for (const poolOption of pools) {
      const payload = { ...basePayload, pool: poolOption };
      log("trade.build.pool", { mint, pool: poolOption });
      try {
        response = await fetch(requestUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch (error) {
        log("trade.api.request_error", {
          mint,
          pool: poolOption,
          error: error.message,
        });
        continue;
      }
      if (response.ok) {
        log("trade.api.success", { mint, pool: poolOption, status: response.status });
        break;
      }
      const body = await response.text().catch(() => "");
      log("trade.api.fail", {
        mint,
        pool: poolOption,
        status: response.status,
        error: body,
      });
    }

    if (!response?.ok) {
      log("trade.api.error", { mint, stage: "all_pools", status: response?.status });
      throw new Error("trade request failed on all pools");
    }

    let data;
    try {
      data = await response.json();
    } catch (error) {
      log("trade.api.parse_error", { mint, error: error.message });
      throw new Error("failed to parse trade response");
    }

    const signature = this.extractSignature(data);
    if (!signature) {
      const errorMessage = this.extractErrorDetails(data) ?? "missing signature";
      log("trade.api.error", { mint, error: errorMessage, payload: data });
      throw new Error(errorMessage);
    }

    log("trade.send", { mint, side, signature });
    await this.confirmSignature(signature);
    return signature;
  }

  extractSignature(data) {
    if (!data) return null;
    if (typeof data === "string") return data;
    if (typeof data.signature === "string") return data.signature;
    if (typeof data.txSignature === "string") return data.txSignature;
    if (data.data && typeof data.data.signature === "string") return data.data.signature;
    if (Array.isArray(data)) {
      const candidate = data.find((item) => typeof item === "string");
      if (candidate) return candidate;
    }
    return null;
  }

  extractErrorDetails(data) {
    if (!data) return null;
    if (typeof data === "string") return data;
    if (Array.isArray(data)) {
      return data.map((entry) => (typeof entry === "string" ? entry : JSON.stringify(entry))).join("; ");
    }
    if (Array.isArray(data.errors) && data.errors.length) {
      return data.errors
        .map((entry) => (typeof entry === "string" ? entry : JSON.stringify(entry)))
        .join("; ");
    }
    if (typeof data.error === "string") return data.error;
    if (typeof data.message === "string") return data.message;
    return null;
  }

  async confirmSignature(signature) {
    const endpoints = [this.primary, this.secondary].filter(Boolean);
    for (const conn of endpoints) {
      try {
        await conn.confirmTransaction(signature, "confirmed");
        const confirmed = await conn.getTransaction(signature, { commitment: "confirmed" });
        const fee = confirmed?.meta?.fee;
        if (Number.isFinite(fee)) {
          this.totalFeesPaid += fee;
          log("trade.fee", {
            signature,
            fee,
            totalFeesPaid: this.totalFeesPaid,
            endpoint: conn.rpcEndpoint,
          });
        }
        return;
      } catch (error) {
        log("trade.confirm.error", {
          error: error.message,
          endpoint: conn.rpcEndpoint,
        });
      }
    }
    throw new Error("all rpc endpoints failed to confirm the trade");
  }
}
