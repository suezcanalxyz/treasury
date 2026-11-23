import { timingSafeEqual } from 'node:crypto';
import { securityHeaders } from '../../gold/auth.js';
import { database } from '../../gold/store.js';
import { advancePaper } from '../../gold/paper.js';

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
      || !Number.isFinite(tick.getTime()) || tick.getTime() > Date.now() + 5000) {
      res.statusCode = 400;
      return res.end();
    }
    const db = await database().connect();
    try {
      await db.query('BEGIN');
      await db.query(
      `INSERT INTO treasury.treasury_gold_quote AS quote_target (singleton,symbol,bid,ask,tick_at) VALUES (true,$1,$2,$3,$4)
       ON CONFLICT (singleton) DO UPDATE SET symbol=excluded.symbol,bid=excluded.bid,ask=excluded.ask,
       tick_at=excluded.tick_at,received_at=now() WHERE excluded.tick_at>=quote_target.tick_at`,
      [symbol, bid, ask, tick],
    );
      await db.query(`INSERT INTO treasury.treasury_gold_quote_history (symbol,bid,ask,tick_at) VALUES ($1,$2,$3,$4) ON CONFLICT (symbol,tick_at) DO NOTHING`,[symbol,bid,ask,tick]);
      const { rows: [demo] } = await db.query(
        `SELECT d.id,d.capital_usd,d.paper_state,s.settings FROM treasury.treasury_demo d
         JOIN treasury.treasury_strategy_revision s USING (strategy_id,revision)
         WHERE d.stopped_at IS NULL AND d.started_at <= $1 FOR UPDATE OF d`, [tick],
      );
      if (demo) {
        const state = advancePaper(demo.paper_state, demo.settings, Number(demo.capital_usd),
          { at: tick.getTime(), bid, ask, symbol });
        if (state.lastTick && state.lastTick !== demo.paper_state?.lastTick) {
          await db.query('UPDATE treasury.treasury_demo SET paper_state=$2 WHERE id=$1', [demo.id, JSON.stringify(state)]);
        }
      }
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
    res.statusCode = 204;
  } catch {
    res.statusCode = 503;
  }
  res.end();
}
