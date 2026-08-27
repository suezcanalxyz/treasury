import fs from "node:fs";
import { SignalEngine } from "../src/engine/SignalEngine.js";
const engine = new SignalEngine();
const lines = fs.readFileSync("data/sample_events.jsonl", "utf8").split("\n").filter(Boolean);
for (const line of lines) {
  const payload = JSON.parse(line);
  const data = payload.data;
  if (data.txType === "create") {
    engine.handleCreate({ ...data, tsMs: Date.parse(payload.timestamp) });
  } else {
    engine.handleTrade({ ...data, tsMs: Date.parse(payload.timestamp) });
  }
}
