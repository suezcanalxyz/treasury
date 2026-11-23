import { timingSafeEqual } from 'node:crypto';
import { securityHeaders } from '../../gold/auth.js';
import { database } from '../../gold/store.js';

export default async function ingestQuote(req, res) {
  securityHeaders(res);
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    return res.end();
  }
  const key = process.env.TREASURY_QUOTE_KEY;
  const expected = Buffer.from('Bearer ' + (key || ''));
  const actual = Buffer.from(req.headers.authorization || '');
  if (!key || key.length < 32 || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    res.statusCode = 403;
    return res.end();
  }
  try {
    const { symbol, bid, ask, tickAt } = typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {};
    const tick = new Date(tickAt);
    if (typeof symbol !== 'string' || !/^[a-z0-9._-]{1,32}$/i.test(symbol)
      || !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid
      || !Number.isFinite(tick.getTime()) || tick.getTime() > Date.now() + 60_000) {
      res.statusCode = 400;
      return res.end();
    }
    await database().query(
      `INSERT INTO treasury_gold_quote (singleton,symbol,bid,ask,tick_at) VALUES (true,$1,$2,$3,$4)
       ON CONFLICT (singleton) DO UPDATE SET symbol=excluded.symbol,bid=excluded.bid,ask=excluded.ask,
       tick_at=excluded.tick_at,received_at=now() WHERE excluded.tick_at>=treasury_gold_quote.tick_at`,
      [symbol, bid, ask, tick],
    );
    res.statusCode = 204;
  } catch {
    res.statusCode = 503;
  }
  res.end();
}
