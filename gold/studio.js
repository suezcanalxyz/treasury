import {listDrafts} from './draft-store.js';
import { database, parameters } from './store.js';
import { renderDashboard } from './dashboard.js';
import { workspaceSubjectForRequest,adminSubjectForRequest } from './auth.js';
import {getGoldReference,persistGoldReference,loadGoldReferenceHistory} from './reference-gold.js';
import {getMacroHeadlines} from './market-headlines.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function textarea(name, label, value, max = 8000) {
  return `<label>${label}<textarea name="${name}" dir="auto" maxlength="${max}">${escape(value)}</textarea></label>`;
}

export async function studio(query, req) {
  const notices=new Map([['broker-requested','Broker session requested · authorize locally in Treasury Connect'],['broker-stopping','Broker stop requested · waiting for terminal acknowledgement'],['team-updated','Treasury membership updated'],['stopping','Stop requested · waiting for a fresh quote to close virtual positions'],['feed-not-ready','Connect a demo wallet and fresh XAUUSD feed before starting'],['preset','Paper baseline installed · technical fixture only'],['approved','Strategy approved for paper testing'],['approval-pending','Approval requires completed positive paper evidence with at least 10 closed trades and no open exposure'],['saved','Revisione salvata'],['started','Sessione demo avviata'],['stopped','Sessione demo terminata'],['invalid','Parametri non validi'],['conflict','Conflitto fra revisioni'],['unavailable','Operazione database non riuscita'],['note-saved','Record saved successfully'],['nickname-saved','Nickname updated'],['mt5-pending','MT5 connection request created. A signed MT5 bridge proof is required before verification.']]);
  const upstream=Promise.all([getGoldReference(),getMacroHeadlines()]);
  try {
    const db=database();
    const subject=await workspaceSubjectForRequest(req);
    const [{rows:list},{rows:sessions},{rows:quotes},{rows:ticks},{rows:researchNotes},{rows:profiles},{rows:mt5Connections},{rows:feedSources}]=await Promise.all([
      db.query(`SELECT DISTINCT ON (s.strategy_id) s.*,a.evidence AS approval_evidence FROM treasury.treasury_strategy_revision s LEFT JOIN treasury.strategy_paper_approval a ON a.strategy_id=s.strategy_id AND a.revision=s.revision AND a.author_subject=s.author_subject WHERE s.author_subject=$1 ORDER BY s.strategy_id,s.revision DESC LIMIT 100`,[subject]),
      db.query('SELECT d.*,s.title FROM treasury.treasury_demo d JOIN treasury.treasury_strategy_revision s USING (strategy_id,revision) WHERE d.author_subject=$1 AND d.market_source=\'live_quote\' ORDER BY (d.stopped_at IS NULL) DESC,d.started_at DESC LIMIT 100',[subject]),
      db.query('SELECT q.* FROM treasury.account_quote q JOIN treasury.treasury_mt5_connection c ON c.id=q.connection_id JOIN treasury.treasury_mt5_device d ON d.id=c.device_id WHERE c.author_subject=$1 AND d.revoked_at IS NULL AND q.device_id=c.device_id ORDER BY c.wallet_observed_at DESC LIMIT 1',[subject]),
      Promise.resolve({rows:[]}), // Account-specific candles loaded by the authenticated market endpoint.
      db.query('SELECT id,title,category,content,created_at FROM treasury.treasury_research_note WHERE author_subject=$1 ORDER BY created_at DESC LIMIT 50',[subject]),
      db.query('SELECT nickname FROM treasury.treasury_user_profile WHERE author_subject=$1',[subject]),
      db.query('SELECT id,broker_server,account_login,environment,status,challenge_nonce,challenge_expires_at,verified_at FROM treasury.treasury_mt5_connection WHERE author_subject=$1 ORDER BY created_at DESC LIMIT 4',[subject]),
      db.query(`SELECT q.connection_id::text AS source_id,q.symbol,CASE WHEN q.tick_at>now()-interval '45 seconds' THEN 'connected' ELSE 'stale' END AS state,q.tick_at AS last_tick_at,q.received_at AS last_heartbeat_at,c.broker_server,c.account_login,'account-feed' AS worker_version FROM treasury.account_quote q JOIN treasury.treasury_mt5_connection c ON c.id=q.connection_id WHERE c.author_subject=$1 ORDER BY q.received_at DESC LIMIT 3`,[subject]),
    ]);
    const {rows:devices}=await db.query('SELECT id,paired_at,last_seen_at FROM treasury.treasury_mt5_device WHERE author_subject=$1 AND revoked_at IS NULL AND (paired_at IS NOT NULL OR pairing_expires_at>now()) ORDER BY created_at DESC LIMIT 20',[subject]);
    const team=adminSubjectForRequest(req)?{members:(await db.query('SELECT subject,enabled FROM treasury.workspace_member ORDER BY added_at')).rows,invites:(await db.query('SELECT email,expires_at,redeemed_at FROM treasury.workspace_invite ORDER BY added_at DESC LIMIT 100')).rows}:null;
    const drafts=await listDrafts(db);
    const requested=query.get('strategy');
    const selected=requested==='new'?null:(list.find(s=>s.strategy_id===requested)??list[0]??null);
    const {rows:history}=selected?await db.query('SELECT * FROM treasury.treasury_strategy_revision WHERE strategy_id=$1 AND author_subject=$2 ORDER BY revision DESC LIMIT 100',[selected.strategy_id,subject]):{rows:[]};
    const [{rows:annotations},{rows:evidence}]=selected ? await Promise.all([
      db.query('SELECT id,strategy_id,revision,tick_at,price,kind,note,created_at FROM treasury.treasury_chart_annotation WHERE strategy_id=$1 AND author_subject=$2 ORDER BY created_at DESC LIMIT 200',[selected.strategy_id,subject]),
      db.query('SELECT id,strategy_id,revision,filename,mime_type,prompt,analysis_prompt,created_at FROM treasury.treasury_strategy_evidence WHERE strategy_id=$1 AND author_subject=$2 ORDER BY created_at DESC LIMIT 30',[selected.strategy_id,subject])
    ]) : [{rows:[]},{rows:[]}];
    const viewingSession=sessions.find(x=>!x.stopped_at)??sessions[0];
    const [{rows:legs},{rows:rotations}]=viewingSession?await Promise.all([
      db.query('SELECT l.*,s.title FROM treasury.treasury_demo_leg l JOIN treasury.treasury_strategy_revision s USING(strategy_id,revision) WHERE l.demo_id=$1 ORDER BY l.slot_number',[viewingSession.id]),
      db.query('SELECT slot_number,previous_strategy_id,strategy_id,revision,reason,created_at FROM treasury.treasury_demo_rotation WHERE demo_id=$1 ORDER BY created_at DESC LIMIT 20',[viewingSession.id])
    ]):[{rows:[]},{rows:[]}];
    const {rows:performanceLegs}=await db.query(
      'SELECT l.strategy_id,l.revision,l.allocated_usd,l.paper_state,d.stopped_at FROM treasury.treasury_demo_leg l JOIN treasury.treasury_demo d ON d.id=l.demo_id WHERE d.author_subject=$1 AND d.market_source=\'live_quote\' AND d.stopped_at IS NOT NULL ORDER BY d.started_at DESC LIMIT 200',[subject]);
    const [reference,headlines]=await upstream;
    if(reference?.fresh)await persistGoldReference(db,reference).catch(()=>{});
    const referencePoints=await loadGoldReferenceHistory(db).catch(()=>[]);
    const profile=profiles[0]??{nickname:'republic'};
    const draft=requested==='new'?drafts.find(d=>d.id===query.get('draft')):null;
    const editor=render(list,selected,history,sessions[0],quotes[0],query.get('result'),profile,draft);
    return renderDashboard({brokerEnabled:process.env.TREASURY_BROKER_EXECUTION_ENABLED==='true',liveEnabled:process.env.TREASURY_LIVE_EXECUTION_ENABLED==='true',team,strategies:list,drafts,sessions,quote:quotes[0],ticks,selected,editor,notes:researchNotes,annotations,evidence,legs,rotations,performanceLegs,profile,mt5Connections,devices,feedSources,reference,referencePoints,headlines,notice:notices.get(query.get('result'))||''});
  } catch (error) {
    const known=new Map([['28P01','DB-CREDENTIALS'],['28000','DB-ROLE'],['42P01','DB-SCHEMA'],['42501','DB-PERMISSIONS'],['ENOTFOUND','DB-HOST'],['SELF_SIGNED_CERT_IN_CHAIN','DB-TLS'],['UNABLE_TO_VERIFY_LEAF_SIGNATURE','DB-TLS'],['DEPTH_ZERO_SELF_SIGNED_CERT','DB-TLS'],['ECONNREFUSED','DB-NETWORK']]);
    const reason=!process.env.TREASURY_DATABASE_URL?'DB-CONFIG':known.get(error?.code)??(String(error?.message).includes('timeout')?'DB-TIMEOUT':'DB-UNKNOWN');
    console.warn('Treasury dashboard unavailable',reason);
    const [reference,headlines]=await upstream;
    return renderDashboard({reference,headlines,error:'Archivio non disponibile · '+reason});
  }
}

const englishParameters={"timeframe":"Candle timeframe (minutes)","fastPeriod":"Fast moving average (candles)","slowPeriod":"Slow moving average (candles)","riskPct":"Risk per trade (%)","maxDrawdownPct":"Maximum drawdown (%)","stopUsd":"Stop distance (USD/oz)","targetUsd":"Target distance (USD/oz)","maxSpreadUsd":"Maximum spread (USD)","maxSlippageUsd":"Maximum slippage (USD)","maxLots":"Maximum lots","cooldownMinutes":"Cooldown between signals (min)","macroPauseMinutes":"Macro event pause (min)"};

function render(list, selected, history, latest, quote, result, profile, draft=null) {
  const active = latest && !latest.stopped_at ? latest : null;
  const state = latest?.paper_state;
  const dollars = value => new Intl.NumberFormat('it-IT', {style:'currency',currency:'USD'}).format(value);
  const notices = new Map([
    ['saved', 'Revision saved.'], ['invalid', 'Check the submitted values.'],
    ['conflict', 'The revision or demo changed. Refresh to review its current state.'],
    ['started', 'Demo session created.'], ['stopped', 'Demo ended.'],
    ['unavailable', 'Could not save. Check the database.'],
  ]);
  return `
<div class="studio-editor">

${notices.has(result) ? `<p role="status">${notices.get(result)}</p>` : ''}
<section class="author-profile"><div class="eyebrow">STRATEGY AUTHOR / PROFILE</div>
 <form method="post" action="/api/gold/actions" class="nickname-form">
  <input type="hidden" name="action" value="save-nickname">
  <label>Nickname (visible on new strategy revisions)<input name="nickname" required pattern="[a-zA-Z0-9_][a-zA-Z0-9_-]{2,31}" maxlength="32" value="${escape(profile.nickname)}"></label>
  <button type="submit">Update nickname</button>
 </form><p class="muted">Your verified Suez Identity subject is the ownership key. Changing the nickname never changes ownership or the attribution of earlier revisions.</p></section>
<section><h2 data-i18n="strategies">Strategies & tuning</h2><nav aria-label="Strategie"><a href="/?strategy=new" data-i18n="newStrategyLabel">Create new strategy</a>
${list.map(row => `<a href="/?strategy=${row.strategy_id}">${escape(row.title)}</a>`).join('')}</nav>
<form method="post" action="/api/gold/actions">
<input type="hidden" name="action" value="save"><input type="hidden" name="id" value="${selected?.strategy_id ?? ''}">
<input type="hidden" name="revision" value="${selected?.revision ?? 0}">
<label><span data-i18n="title">Strategy name</span><input name="title" dir="auto" maxlength="120" required value="${escape(selected?.title??draft?.payload?.title??'MA crossover · Starter')}"></label>
${textarea('thesis', '<span data-i18n="thesis">Hypothesis & observations</span>', selected?.thesis??draft?.payload?.idea??'Experimental moving-average crossover; no performance has been validated.')}
<div class="grid">${textarea('entry', '<span data-i18n="entry">Entry & invalidation</span>', selected?.entry_rules??draft?.payload?.entry??'Entry after a moving-average crossover confirmed at candle close.')}${textarea('exit', '<span data-i18n="exit">Exit & position management</span>', selected?.exit_rules??draft?.payload?.exit??'Exit on target, stop loss, reversal or maximum drawdown.')}</div>
${textarea('notes', '<span data-i18n="tuning">Tuning notes & results</span>', selected?.tuning_notes??(draft?'Source draft '+draft.id+' · revision '+draft.current_revision+'\n'+draft.payload.notes:'') )}
<section class="rule-builder">
<h3>◫ Rule Builder · Demo execution</h3><p class="muted">These parameters are executed in paper mode. Extra variables below are stored for research, not executed.</p>
<div class="grid">
<label>Entry condition<select name="entryCondition"><option value="ma_crossover" ${selected?.settings?.rules?.entryCondition!=='observe_only'?'selected':''}>MA crossover</option><option value="observe_only" ${selected?.settings?.rules?.entryCondition==='observe_only'?'selected':''}>Observe only · no auto-entry</option></select></label>
<label>Entry from (UTC)<input name="tradeWindowStart" type="time" value="${escape(selected?.settings?.rules?.tradeWindowStart??'00:00')}" required></label>
<label>Entry until (UTC)<input name="tradeWindowEnd" type="time" value="${escape(selected?.settings?.rules?.tradeWindowEnd??'23:59')}" required></label>
<label>Stop-loss unit<select name="stopMode"><option value="usd" ${selected?.settings?.rules?.stopMode!=='percent'?'selected':''}>USD per oz</option><option value="percent" ${selected?.settings?.rules?.stopMode==='percent'?'selected':''}>% of entry price</option></select></label>
<label>Stop-loss distance<input name="stopValue" type="number" min="0.01" max="1000" step="0.01" value="${escape(selected?.settings?.rules?.stopValue??selected?.settings?.stopUsd??5)}" required></label>
<label>Take-profit unit<select name="targetMode"><option value="usd" ${selected?.settings?.rules?.targetMode!=='percent'?'selected':''}>USD per oz</option><option value="percent" ${selected?.settings?.rules?.targetMode==='percent'?'selected':''}>% of entry price</option></select></label>
<label>Take-profit distance<input name="targetValue" type="number" min="0.01" max="10000" step="0.01" value="${escape(selected?.settings?.rules?.targetValue??selected?.settings?.targetUsd??10)}" required></label>
</div>
<label>Custom variables (JSON array, e.g. [{"name":"volatility","value":1.5}])<textarea name="customVariables" rows="3" dir="ltr">${escape(JSON.stringify(selected?.settings?.rules?.customVariables??[],null,2))}</textarea></label>
</section>
<details open><summary data-i18n="advanced">Advanced parameters</summary><div class="grid">${Object.entries(parameters).map(([key,[label,min,max,seed,step]]) =>
  `<label><span data-i18n="param_${key}">${escape(englishParameters[key]||label)}</span><input required name="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${selected?.settings?.[key] ?? seed}"></label>`).join('')}</div></details>
<details><summary data-i18n="configuration">Configuration and source</summary>
<label><span data-i18n="importConfiguration">Import configuration</span><input type="file" accept=".json" data-import-target="textarea[name=config]" data-max-bytes="8000"><span role="status"></span></label>
<label><span data-i18n="importSource">Import source</span><input type="file" accept=".py,.mq5,.txt" data-import-target="textarea[name=script]" data-max-bytes="50000"><span role="status"></span></label>
${textarea('config', '<span data-i18n="configurationJson">JSON configuration (overrides parameters above)</span>', '')}
${textarea('script', '<span data-i18n="sourceScript">Source .py or .mq5 for review</span>', selected?.source_script, 50_000)}</details>
<button data-i18n="saveRevision">Save strategy revision</button></form>
${history.length ? `<h3 data-i18n="history">Revision history</h3>${history.map(row => `<details><summary>Revision ${row.revision} · ${escape(row.created_at.toISOString())}</summary>
<p dir="auto">${escape(row.thesis)}</p><p dir="auto">${escape(row.entry_rules)}</p><p dir="auto">${escape(row.exit_rules)}</p>
<p dir="auto">${escape(row.tuning_notes)}</p><pre>${escape(JSON.stringify(row.settings, null, 2))}</pre>
${row.source_script ? `<pre dir="auto">${escape(row.source_script)}</pre>` : ''}</details>`).join('')}` : ''}</section></div>`;
}
