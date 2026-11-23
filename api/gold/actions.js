import { randomUUID } from 'node:crypto';
import { adminSubjectForRequest, securityHeaders } from '../../gold/auth.js';
import { database, validateSettings } from '../../gold/store.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function formData(req) {
  const supplied = req.body;
  if (supplied !== undefined) {
    const encoded = typeof supplied === 'string' ? supplied : new URLSearchParams(supplied).toString();
    if (Buffer.byteLength(encoded) > 256_000) throw new RangeError('Input troppo grande');
    return new URLSearchParams(encoded);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk);
    if (size > 256_000) throw new RangeError('Input troppo grande');
    chunks.push(Buffer.from(chunk));
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

const go = (res, location) => {
  res.statusCode = 303;
  res.setHeader('Location', location);
  res.end();
};

export default async function actions(req, res) {
  securityHeaders(res);
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    return res.end();
  }
  const subject = adminSubjectForRequest(req);
  if (!subject || req.headers.origin !== 'https://treasury.suezcanal.xyz') {
    res.statusCode = 403;
    return res.end('Accesso negato');
  }
  try {
    const form = await formData(req);
    const action = form.get('action');
    const existing = form.get('id');
    if (existing && !uuid.test(existing)) throw new RangeError('Strategia non valida');
    const revision = Number(form.get('revision') || 0);
    if (!Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647) throw new RangeError();
    if (action === 'save-note') {
      const title = form.get('note_title')?.trim() || '';
      const category = form.get('note_category') || '';
      const content = form.get('note_content')?.trim() || '';
      if (!title || title.length > 120 || !['observation','dataset','signal','research'].includes(category)
        || !content || content.length > 12000) throw new RangeError('Invalid research record');
      await database().query(
        'INSERT INTO treasury.treasury_research_note (id,author_subject,title,category,content) VALUES ($1,$2,$3,$4,$5)',
        [randomUUID(), subject, title, category, content],
      );
      return go(res, '/?result=note-saved#research-journal');
    }
    if (action === 'save') {
      const id = existing || randomUUID();
      const title = form.get('title')?.trim();
      if (!title || title.length > 120 || Boolean(existing) !== Boolean(revision)) throw new RangeError();
      const fields = ['thesis', 'entry', 'exit', 'notes', 'script'].map(key => form.get(key) || '');
      if (fields.some((value, i) => value.length > (i === 4 ? 50_000 : 8_000))) throw new RangeError();
      const config = form.get('config')?.trim();
      const settings = validateSettings(config ? JSON.parse(config) : Object.fromEntries(form));
      const inserted = await database().query(
        `INSERT INTO treasury.treasury_strategy_revision
         (strategy_id, revision, title, thesis, entry_rules, exit_rules, tuning_notes, source_script, settings, author_subject)
         SELECT $1::uuid,$2::int+1,$3,$4,$5,$6,$7,$8,$9,$10
         WHERE $2::int=0 OR EXISTS (
           SELECT 1 FROM treasury.treasury_strategy_revision WHERE strategy_id=$1::uuid AND revision=$2::int
         ) ON CONFLICT DO NOTHING RETURNING revision`,
        [id, revision, title, ...fields, JSON.stringify(settings), subject],
      );
      return go(res, `/?strategy=${id}&result=${inserted.rowCount ? 'saved' : 'conflict'}`);
    }
    if (action === 'start') {
      const capital = form.get('capital') || '';
      if (!existing || !revision || !/^\d{1,10}(\.\d{1,2})?$/.test(capital) || Number(capital) <= 0) throw new RangeError();
      const started = await database().query(
        `INSERT INTO treasury.treasury_demo (id,strategy_id,revision,capital_usd,author_subject)
         SELECT $1,strategy_id,revision,$4,$5 FROM treasury.treasury_strategy_revision
         WHERE strategy_id=$2 AND revision=$3 ON CONFLICT DO NOTHING`,
        [randomUUID(), existing, revision, capital, subject],
      );
      return go(res, `/?strategy=${existing}&result=${started.rowCount ? 'started' : 'conflict'}`);
    }
    if (action === 'stop') {
      const id = form.get('demo');
      if (!uuid.test(id || '')) throw new RangeError();
      await database().query('UPDATE treasury.treasury_demo SET stopped_at=now() WHERE id=$1 AND stopped_at IS NULL', [id]);
      return go(res, '/?result=stopped');
    }
    throw new RangeError();
  } catch (error) {
    return go(res, error instanceof RangeError || error instanceof SyntaxError ? '/?result=invalid' : '/?result=unavailable');
  }
}
