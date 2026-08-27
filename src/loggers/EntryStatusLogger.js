import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const logDir = path.join(process.cwd(), "data", "entry-status");
const logPath = path.join(logDir, "session.log");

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

export const logSessionEntry = (data) => {
  appendLog({
    type: "entry",
    ts: Date.now(),
    ...data,
  });
};

export const logSessionStatus = (data) => {
  appendLog({
    type: "status",
    ts: Date.now(),
    ...data,
  });
};
