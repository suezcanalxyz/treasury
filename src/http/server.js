import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { log } from "../logger.js";

export const createServer = (engine, port = 3000) => {
  const assetsDir = path.resolve("./src/http");
  const dashboardPath = path.join(assetsDir, "dashboard.html");
  const dashboardHtml = fs.existsSync(dashboardPath)
    ? fs.readFileSync(dashboardPath, "utf8")
    : "<h1>Dashboard missing</h1>";

  const deriveTokenState = (token) => {
    if (token?.state) return token.state;
    if (token?.position) {
      return token.position.exiting ? "EXITING" : "POSITION";
    }
    return null;
  };

  const server = http.createServer((req, res) => {
    if (req.url === "/") {
      res.writeHead(302, { Location: "/dashboard" });
      res.end();
      return;
    }
    if (req.url === "/dashboard") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(dashboardHtml);
      return;
    }
    if (req.url?.startsWith("/state")) {
      const mint = req.url === "/state" ? null : req.url.replace("/state/", "");
      const entries = Array.from(engine.store.all())
        .filter((token) => !token._dropped)
        .map((token) => {
        const metrics8 = token.metrics?.metrics8 ?? {};
        const metrics25 = token.metrics?.metrics25 ?? {};
        const devSellState = engine.devSell?.getState?.(token.mint) ?? { absorbed: false };
        const state = deriveTokenState(token);
        return {
          mint: token.mint,
          state,
          name: token.name ?? token.metadata?.name ?? token.metadata?.symbol ?? null,
          decision: token.decisions.slice(-1)[0] ?? null,
          metrics8,
          metrics25,
          holdersProxy: metrics8.holdersProxy ?? metrics25.holdersProxy ?? 0,
          devSell: devSellState,
          position: token.position,
        };
      });
      const openPositions = Array.from(engine.store.all())
        .filter((token) => token.position)
        .map((token) => {
          const state = deriveTokenState(token);
          return {
            mint: token.mint,
            name: token.name ?? token.metadata?.name ?? null,
            entryPrice: token.position.entryPriceProxy ?? null,
            entryTokenQty: token.position.entryTokenQty ?? null,
            entrySol: token.position.entrySol ?? null,
            state,
            levels: token.position.exitLevels ?? null,
          };
        });
      const payload = mint ? entries.find((entry) => entry.mint === mint) ?? null : entries;
      const walletHoldings = engine.ledger.getWalletHoldings?.(engine.walletPublicKey) ?? [];
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ payload, openPositions, walletHoldings }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(port, () => log("http.server", { port }));
  return server;
};
