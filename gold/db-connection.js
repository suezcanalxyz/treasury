// Connection settings are deliberately independent of the pg driver for testing.
export function connectionOptions(connectionString, caPem) {
  if (!connectionString) throw new Error('Storage unavailable');
  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Invalid PostgreSQL URL');
  const mode = url.searchParams.get('sslmode');
  if (mode && !['require', 'verify-ca', 'verify-full'].includes(mode)) {
    throw new Error('PostgreSQL TLS verification must not be disabled');
  }
  for (const key of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey']) url.searchParams.delete(key);
  const ca = caPem?.replace(/\\n/g, '\n').trim();
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, servername: url.hostname, ...(ca ? { ca } : {}) },
    max: 1,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
  };
}
