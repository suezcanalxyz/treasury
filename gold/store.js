import pg from 'pg';

let pool;

export function database() {
  const connectionString = process.env.TREASURY_DATABASE_URL;
  if (!connectionString) throw new Error('Storage unavailable');

  // Do not let URL sslmode parameters override node-postgres TLS verification.
  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('Invalid PostgreSQL URL');
  }
  if (['disable', 'allow', 'prefer'].includes(url.searchParams.get('sslmode'))) {
    throw new Error('PostgreSQL TLS verification must not be disabled');
  }
  for (const key of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey']) {
    url.searchParams.delete(key);
  }
  const ca = process.env.TREASURY_DB_CA_PEM?.replace(/\\n/g, '\n').trim();
  pool ??= new pg.Pool({
    connectionString: url.toString(),
    ssl: {
      rejectUnauthorized: true,
      servername: url.hostname,
      ...(ca ? { ca } : {}),
    },
    max: 1,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
  });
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
  return settings;
}
