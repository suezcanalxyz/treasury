import { database, parameters } from './store.js';
import { renderDashboard } from './dashboard.js';
import { adminSubjectForRequest } from './auth.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function textarea(name, label, value, max = 8000) {
  return `<label>${label}<textarea name="${name}" dir="auto" maxlength="${max}">${escape(value)}</textarea></label>`;
}

export async function studio(query, req) {
  const notices=new Map([['saved','Revisione salvata'],['started','Sessione demo avviata'],['stopped','Sessione demo terminata'],['invalid','Parametri non validi'],['conflict','Conflitto fra revisioni'],['unavailable','Operazione database non riuscita'],['note-saved','Record saved successfully']]);
  try {
    const db=database();
    const subject=adminSubjectForRequest(req);
    const [{rows:list},{rows:sessions},{rows:quotes},{rows:ticks},{rows:researchNotes}]=await Promise.all([
      db.query('SELECT DISTINCT ON (strategy_id) * FROM treasury.treasury_strategy_revision ORDER BY strategy_id,revision DESC LIMIT 100'),
      db.query('SELECT d.*,s.title FROM treasury.treasury_demo d JOIN treasury.treasury_strategy_revision s USING (strategy_id,revision) ORDER BY (d.stopped_at IS NULL) DESC,d.started_at DESC LIMIT 100'),
      db.query('SELECT * FROM treasury.treasury_gold_quote WHERE singleton'),
      db.query('SELECT symbol,bid,ask,tick_at FROM (SELECT symbol,bid,ask,tick_at FROM treasury.treasury_gold_quote_history WHERE tick_at > now() - interval \'7 days\' ORDER BY tick_at DESC LIMIT 1500) x ORDER BY tick_at ASC'),
      db.query('SELECT id,title,category,content,created_at FROM treasury.treasury_research_note WHERE author_subject=$1 ORDER BY created_at DESC LIMIT 50',[subject]),
    ]);
    const requested=query.get('strategy');
    const selected=requested==='new'?null:(list.find(s=>s.strategy_id===requested)??list[0]??null);
    const {rows:history}=selected?await db.query('SELECT * FROM treasury.treasury_strategy_revision WHERE strategy_id=$1 ORDER BY revision DESC LIMIT 100',[selected.strategy_id]):{rows:[]};
    const editor=render(list,selected,history,sessions[0],quotes[0],query.get('result'));
    return renderDashboard({strategies:list,sessions,quote:quotes[0],ticks,selected,editor,notes:researchNotes,notice:notices.get(query.get('result'))||''});
  } catch (error) {
    const known=new Map([['28P01','DB-CREDENTIALS'],['28000','DB-ROLE'],['42P01','DB-SCHEMA'],['42501','DB-PERMISSIONS'],['ENOTFOUND','DB-HOST'],['SELF_SIGNED_CERT_IN_CHAIN','DB-TLS'],['UNABLE_TO_VERIFY_LEAF_SIGNATURE','DB-TLS'],['DEPTH_ZERO_SELF_SIGNED_CERT','DB-TLS'],['ECONNREFUSED','DB-NETWORK']]);
    const reason=!process.env.TREASURY_DATABASE_URL?'DB-CONFIG':known.get(error?.code)??(String(error?.message).includes('timeout')?'DB-TIMEOUT':'DB-UNKNOWN');
    console.warn('Treasury dashboard unavailable',reason);
    return renderDashboard({error:'Archivio non disponibile · '+reason});
  }
}

function render(list, selected, history, latest, quote, result) {
  const active = latest && !latest.stopped_at ? latest : null;
  const state = latest?.paper_state;
  const dollars = value => new Intl.NumberFormat('it-IT', {style:'currency',currency:'USD'}).format(value);
  const notices = new Map([
    ['saved', 'Revisione salvata.'], ['invalid', 'Controlla i valori inseriti.'],
    ['conflict', 'La revisione o il demo è già cambiato. Verifica lo stato aggiornato.'],
    ['started', 'Sessione demo registrata.'], ['stopped', 'Sessione terminata.'],
    ['unavailable', 'Salvataggio non riuscito. Verifica il database.'],
  ]);
  return `
<style>
section{padding:1rem 0;border-top:1px solid #41443c} label{display:block;margin:.8rem 0}
input,textarea,select{box-sizing:border-box;background:#1d211e;color:inherit;border:1px solid #6b6f63;border-radius:.35rem;padding:.55rem;width:100%;font:inherit}
textarea{min-height:6rem} .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(13rem,1fr));gap:0 1rem}
summary{cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere} nav a{margin:.25rem}
</style>
${notices.has(result) ? `<p role="status">${notices.get(result)}</p>` : ''}
<section><h2>Gold demo · XAU/USD</h2><p>Paper trading in USD. Motore demo a incrocio di medie mobili. Le regole scritte e i sorgenti restano disponibili per revisione.</p>
${quote ? `<p>${escape(quote.symbol)} · Bid ${escape(quote.bid)} · Ask ${escape(quote.ask)} · Ultimo tick ${escape(quote.tick_at.toISOString())}
${Date.now() - quote.received_at > 60_000 ? ' · Worker non connesso' : ''}</p>` : '<p>In attesa di quotazioni dal worker MT5.</p>'}
${active ? `<p><strong>${escape(active.title)}</strong> · revisione ${active.revision} · $${escape(active.capital_usd)}</p>
<form method="post" action="/api/gold/actions"><input type="hidden" name="action" value="stop"><input type="hidden" name="demo" value="${active.id}"><button>Termina sessione</button><p>La sessione conserva l’ultima valutazione. Una posizione aperta non viene liquidata al termine.</p></form>`
: selected ? `<form method="post" action="/api/gold/actions"><input type="hidden" name="action" value="start">
<input type="hidden" name="id" value="${selected.strategy_id}"><input type="hidden" name="revision" value="${selected.revision}">
<p>${escape(selected.title)} · revisione ${selected.revision}</p>
<label>Capitale virtuale (USD)<input name="capital" type="number" min=".01" step=".01" required></label><button>Avvia sessione demo</button></form>` : '<p>Salva la prima strategia per avviare una sessione.</p>'}${state ? `<h3>${active ? 'Risultati della sessione' : 'Ultima sessione conclusa'}</h3>
<p>Equity ${dollars(state.equity)} · P&L realizzato ${dollars(state.realized)} · Operazioni chiuse ${state.tradeCount}
${state.halted ? ' · Limite drawdown raggiunto' : ''}</p>
${state.position ? `<p>${state.position.side === 'long' ? 'Long' : 'Short'} · ${state.position.ounces} oz · Entrata ${dollars(state.position.entry)}</p>` : ''}
<ul>${state.trades.slice(0, 12).map(trade => `<li>${new Date(trade.closedAt).toISOString()} · ${escape(trade.reason)} · ${dollars(trade.pnl)}</li>`).join('')}</ul>` : ''}</section>
<section><h2 data-i18n="strategies">Strategies & tuning</h2><nav aria-label="Strategie"><a href="/?strategy=new" data-i18n="newStrategyLabel">Create new strategy</a>
${list.map(row => `<a href="/?strategy=${row.strategy_id}">${escape(row.title)}</a>`).join('')}</nav>
<form method="post" action="/api/gold/actions">
<input type="hidden" name="action" value="save"><input type="hidden" name="id" value="${selected?.strategy_id ?? ''}">
<input type="hidden" name="revision" value="${selected?.revision ?? 0}">
<label><span data-i18n="title">Strategy name</span><input name="title" dir="auto" maxlength="120" required value="${escape(selected?.title??'MA Crossover · Starter')}"></label>
${textarea('thesis', '<span data-i18n="thesis">Hypothesis & observations</span>', selected?.thesis??'Preset sperimentale su incrocio di medie mobili; performance non validate.')}
<div class="grid">${textarea('entry', '<span data-i18n="entry">Entry & invalidation</span>', selected?.entry_rules??'Ingresso solo dopo incrocio MA confermato alla chiusura candela.')}${textarea('exit', '<span data-i18n="exit">Exit & position management</span>', selected?.exit_rules??'Uscita per target, stop loss, inversione o drawdown massimo.')}</div>
${textarea('notes', '<span data-i18n="tuning">Tuning notes & results</span>', selected?.tuning_notes)}
<details open><summary data-i18n="advanced">Advanced parameters</summary><div class="grid">${Object.entries(parameters).map(([key,[label,min,max,seed,step]]) =>
  `<label>${label}<input required name="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${selected?.settings?.[key] ?? seed}"></label>`).join('')}</div></details>
<details><summary data-i18n="configuration">Configuration and source</summary>
<label>Carica configurazione <input type="file" accept=".json" data-import-target="textarea[name=config]" data-max-bytes="8000"><span role="status"></span></label>
<label>Carica sorgente <input type="file" accept=".py,.mq5,.txt" data-import-target="textarea[name=script]" data-max-bytes="50000"><span role="status"></span></label>
${textarea('config', 'JSON da importare (sostituisce i parametri sopra se compilato)', '')}
${textarea('script', 'Sorgente .py o .mq5 da revisionare', selected?.source_script, 50_000)}</details>
<button data-i18n="saveRevision">Save strategy revision</button></form>
${history.length ? `<h3 data-i18n="history">Revision history</h3>${history.map(row => `<details><summary>Revisione ${row.revision} · ${escape(row.created_at.toISOString())}</summary>
<p dir="auto">${escape(row.thesis)}</p><p dir="auto">${escape(row.entry_rules)}</p><p dir="auto">${escape(row.exit_rules)}</p>
<p dir="auto">${escape(row.tuning_notes)}</p><pre>${escape(JSON.stringify(row.settings, null, 2))}</pre>
${row.source_script ? `<pre dir="auto">${escape(row.source_script)}</pre>` : ''}</details>`).join('')}` : ''}</section><script src="/treasury-upload.js" defer></script>`;
}
