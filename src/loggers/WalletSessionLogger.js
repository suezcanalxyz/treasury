import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const sessionId = `${Date.now()}-${process.pid}`;
const logDir = path.join(process.cwd(), "data", "wallet-sessions");
const logPath = path.join(logDir, `wallet-${sessionId}.log`);

const ensureDir = () => {
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }
};

const append = (entry) => {
  ensureDir();
  const line = `${JSON.stringify(entry)}${os.EOL}`;
  fs.appendFileSync(logPath, line, "utf8");
};

export const logWalletSessionMovement = (data) => {
  append({ ...data, type: "wallet" });
};

export const logWalletSessionStatus = (data) => {
  append({ ...data, type: "status" });
};

export const logWalletSessionEntry = (data) => {
  append({ ...data, type: "entry" });
};
