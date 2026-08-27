import fs from "node:fs";
import path from "node:path";

import { log } from "../logger.js";

const DEFAULT_PATH = path.join(process.cwd(), "data", "position-history.csv");
const csvPath = process.env.POSITION_HISTORY_CSV || DEFAULT_PATH;
const HEADER = "timestamp,action,mint,name,entryPrice,exitPrice,pnlPct,signature,notes\n";
let headerWritten = false;

const ensureCsv = () => {
  if (headerWritten) return;
  try {
    fs.mkdirSync(path.dirname(csvPath), { recursive: true });
    if (!fs.existsSync(csvPath)) {
      fs.writeFileSync(csvPath, HEADER, { encoding: "utf-8" });
    }
    headerWritten = true;
  } catch (error) {
    log("position_history.error", { error: error.message, path: csvPath });
  }
};

const quoteValue = (value) => {
  if (value === null || value === undefined) return "";
  const normalized = String(value);
  return `"${normalized.replace(/"/g, '""')}"`;
};

export const logPositionHistory = ({
  action,
  mint,
  name,
  entryPrice,
  exitPrice,
  pnlPct,
  signature,
  notes,
}) => {
  ensureCsv();
  const line = [
    new Date().toISOString(),
    action,
    mint,
    name,
    entryPrice,
    exitPrice,
    pnlPct,
    signature,
    notes,
  ]
    .map((value) => quoteValue(value))
    .join(",");
  try {
    fs.appendFileSync(csvPath, `${line}\n`, { encoding: "utf-8" });
  } catch (error) {
    log("position_history.error", { error: error.message, path: csvPath });
  }
};
