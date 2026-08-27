import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const logDir = path.join(process.cwd(), "data", "wallet-movements");
const logPath = path.join(logDir, "movements.log");

const ensureLogDir = () => {
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }
};

const appendLog = (entry) => {
  ensureLogDir();
  const line = `${JSON.stringify(entry)}${os.EOL}`;
  fs.appendFileSync(logPath, line, "utf8");
};

export const logWalletMovement = (data) => {
  appendLog({
    ts: Date.now(),
    ...data,
  });
};
