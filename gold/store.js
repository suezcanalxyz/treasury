import pg from 'pg';
import { connectionOptions } from './db-connection.js';

let pool;

export function database() {
  pool ??= new pg.Pool(connectionOptions(
    process.env.TREASURY_DATABASE_URL, process.env.TREASURY_DB_CA_PEM,
  ));
  return pool;
}

export const parameters = {
  timeframe: ['Intervallo candela (min)', 1, 1440, 15, 1],
  fastPeriod: ['Media veloce (candele)', 2, 200, 10, 1],
  slowPeriod: ['Media lenta (candele)', 3, 400, 30, 1],
  riskPct: ['Rischio per operazione (%)', 0.01, 5, 0.5, 0.01],
  maxDrawdownPct: ['Drawdown massimo (%)', 0.01, 25, 3, 0.01],
  stopUsd: ['Distanza stop (USD per oncia)', 0.01, 500, 5, 0.01],
  targetUsd: ['Distanza target (USD per oncia)', 0.01, 1000, 10, 0.01],
  maxSpreadUsd: ['Spread massimo (USD per oncia)', 0.01, 20, 0.5, 0.01],
  maxSlippageUsd: ['Slippage massimo (USD per oncia)', 0, 20, 0.1, 0.01],
  maxLots: ['Volume massimo (lotti)', 0.01, 10, 0.1, 0.01],
  cooldownMinutes: ['Pausa tra segnali (min)', 0, 1440, 15, 1],
  macroPauseMinutes: ['Finestra attorno a eventi macro (min)', 0, 240, 15, 1],
};

export function validateSettings(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new RangeError('Configurazione non valida');
  const settings = {};
  for (const [key, [label, min, max, , step]] of Object.entries(parameters)) {
    const raw = values[key];
    const number = Number(raw);
    if (typeof raw === 'boolean' || raw == null || raw === '' || !Number.isFinite(number)
      || number < min || number > max || (step === 1 && !Number.isInteger(number))) {
      throw new RangeError(label);
    }
    settings[key] = number;
  }
  if (settings.fastPeriod >= settings.slowPeriod || settings.riskPct > settings.maxDrawdownPct) {
    throw new RangeError('Parametri di rischio o medie incompatibili');
  }
  // Optional strategy rule builder. New revisions preserve their exact parameters.
  // Imported JSON can use nested settings.rules; editor values override them when submitted.
  const ruleValues = values.rules && typeof values.rules==='object' && !Array.isArray(values.rules)
    ? {...values.rules,...Object.fromEntries(Object.entries(values).filter(([k])=>
      ['stopMode','stopValue','targetMode','targetValue','entryCondition','tradeWindowStart','tradeWindowEnd','customVariables'].includes(k)))}
    : values;
  const allowedModes = ['usd', 'percent'];
  const stopMode = ruleValues.stopMode ?? 'usd';
  const targetMode = ruleValues.targetMode ?? 'usd';
  const entryCondition = ruleValues.entryCondition ?? 'ma_crossover';
  const start = ruleValues.tradeWindowStart ?? '00:00';
  const end = ruleValues.tradeWindowEnd ?? '23:59';
  if (!allowedModes.includes(stopMode) || !allowedModes.includes(targetMode)
    || !['ma_crossover','observe_only'].includes(entryCondition)
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(start)
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(end)) {
    throw new RangeError('Invalid strategy rule configuration');
  }
  const stopValue = Number(ruleValues.stopValue ?? settings.stopUsd);
  const targetValue = Number(ruleValues.targetValue ?? settings.targetUsd);
  if (![stopValue,targetValue].every(x=>Number.isFinite(x) && x>0)
    || (stopMode==='percent' && stopValue>25)
    || (targetMode==='percent' && targetValue>100)
    || (stopMode==='usd' && stopValue>1000)
    || (targetMode==='usd' && targetValue>10000)) throw new RangeError('Invalid stop/target');
  let customVariables = ruleValues.customVariables ?? [];
  if (typeof customVariables === 'string') customVariables = customVariables.trim() ? JSON.parse(customVariables) : [];
  if (!Array.isArray(customVariables) || customVariables.length>20 ||
    customVariables.some(v=>!v || typeof v!=='object' || Array.isArray(v)
      || !/^[a-z][a-z0-9_]{0,31}$/.test(v.name||'')
      || !Number.isFinite(Number(v.value)) || Math.abs(Number(v.value))>1000000)) {
    throw new RangeError('Invalid custom variables');
  }
  settings.rules = {
    entryCondition, tradeWindowStart:start, tradeWindowEnd:end,
    stopMode, stopValue, targetMode, targetValue,
    customVariables:customVariables.map(v=>({name:v.name,value:Number(v.value)})),
  };
  return settings;
}
