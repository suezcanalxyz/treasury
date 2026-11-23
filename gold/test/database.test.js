import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectionOptions } from '../db-connection.js';

test('requires a PostgreSQL URL', () => {
  assert.throws(() => connectionOptions(), /Storage unavailable/);
  assert.throws(() => connectionOptions('https://example.com'), /Invalid PostgreSQL URL/);
});
test('refuses TLS downgrade', () => {
  for (const sslmode of ['disable', 'allow', 'prefer']) {
    assert.throws(() => connectionOptions('postgresql://user:pass@db.example.org/postgres?sslmode=' + sslmode), /TLS verification/);
  }
});
test('enforces CA and hostname verification, regardless of URL sslmode', () => {
  const opts = connectionOptions('postgresql://user:pass@db.example.org/postgres?sslmode=require', '-----BEGIN CERTIFICATE-----\\nTEST\\n-----END CERTIFICATE-----');
  assert.equal(opts.ssl.rejectUnauthorized, true);
  assert.equal(opts.ssl.servername, 'db.example.org');
  assert.match(opts.ssl.ca, /CERTIFICATE-----\nTEST/);
  assert.equal(new URL(opts.connectionString).searchParams.has('sslmode'), false);
  assert.equal(opts.max, 1);
});
