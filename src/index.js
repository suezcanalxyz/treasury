import { SignalEngine } from "./engine/SignalEngine.js";
import { createServer } from "./http/server.js";

const engine = new SignalEngine();
engine.start();
createServer(engine, 3000);
