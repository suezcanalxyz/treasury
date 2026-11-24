import {adminSubjectForRequest} from '../../gold/auth.js';
import {manageMembership} from '../../gold/team-membership.js';
import {stopSession} from '../../gold/paper-ledger.js';
import {loadWallets} from '../../gold/wallet-view.js';
import { randomUUID } from 'node:crypto';
import { workspaceSubjectForRequest, securityHeaders } from '../../gold/auth.js';
import { database, validateSettings } from '../../gold/store.js';
import { selectAutoStrategy,loadAutoPool } from '../../gold/auto.js';
import {installGoldCandidates,isExperimental,loadBrokerWarmup,seedResearchPaper} from '../../gold/lab/paper-basket.js';
import {installPreset} from '../../gold/strategy-lifecycle.js';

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
  const subject = await workspaceSubjectForRequest(req);
  if (!subject) return go(res, '/?auth=retry');
  if (req.headers.origin !== 'https://treasury.suezcanal.xyz') {
    res.statusCode = 403;
    return res.end('Richiesta bloccata: origine non valida. Riapri https://treasury.suezcanal.xyz e riprova.');
  }
  try {
    const form = await formData(req);
    const action = form.get('action');
    if(action==='team-member'){
      if(!adminSubjectForRequest(req)){res.statusCode=403;return res.end();}
      await manageMembership(database(),subject,form.get('operation'),form.get('value'));return go(res,'/?result=team-updated#mt5-connect');
    }
    const existing = form.get('id');
    if (existing && !uuid.test(existing)) throw new RangeError('Strategia non valida');
    const revision = Number(form.get('revision') || 0);
    if (!Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647) throw new RangeError();
    if(action==='install-gold-presets'){await installGoldCandidates(database(),subject);return go(res,'/?result=gold-presets');}
    if(action==='install-paper-preset'){const id=await installPreset(database(),subject);return go(res,'/?strategy='+id+'&result=preset#strategy-lab');}
    if(action==='approve-paper'){
      const {rowCount}=await database().query(`INSERT INTO treasury.strategy_paper_approval(strategy_id,revision,author_subject,evidence) SELECT s.strategy_id,s.revision,s.author_subject,'completed_paper' FROM treasury.treasury_strategy_revision s WHERE s.strategy_id=$1 AND s.revision=$2 AND s.author_subject=$3 AND COALESCE(s.settings->>'engine','')<>'gold-research-v1' AND EXISTS (SELECT 1 FROM treasury.treasury_demo_leg l JOIN treasury.treasury_demo d ON d.id=l.demo_id WHERE l.strategy_id=s.strategy_id AND l.revision=s.revision AND d.author_subject=$3 AND d.stopped_at IS NOT NULL AND d.mode='manual' AND d.market_source='live_quote' AND COALESCE((l.paper_state->>'tradeCount')::int,0)>=10 AND COALESCE((l.paper_state->>'realized')::numeric,0)>0 AND l.paper_state->'position'='null'::jsonb AND NOT COALESCE((l.paper_state->>'halted')::boolean,false)) ON CONFLICT DO NOTHING`,[existing,revision,subject]);
      return go(res,'/?strategy='+existing+'&result='+(rowCount?'approved':'approval-pending')+'#strategy-lab');
    }
    if(action==='register-mt5'){
      const broker=String(form.get('broker_server')||'').trim();
      const login=String(form.get('account_login')||'').trim();
      const environment=String(form.get('account_environment')||'demo');
      if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,127}$/.test(broker)
        || !/^[0-9]{4,20}$/.test(login) || !['demo','live'].includes(environment))throw new RangeError('Invalid MetaTrader connection details');
      const nonce=randomUUID();
      await database().query(`
        INSERT INTO treasury.treasury_mt5_connection
        (id,author_subject,broker_server,account_login,environment,status,challenge_nonce,challenge_expires_at)
        VALUES($1,$2,$3,$4,$5,'awaiting_bridge',$6,now()+interval '10 minutes')
        ON CONFLICT(author_subject,broker_server,account_login) DO UPDATE SET
          challenge_nonce=excluded.challenge_nonce,challenge_expires_at=excluded.challenge_expires_at,
          environment=excluded.environment,status='awaiting_bridge',verified_at=NULL
      `,[randomUUID(),subject,broker,login,environment,nonce]);
      return go(res,'/?result=mt5-pending#mt5-connect');
    }
    if (action === 'save-nickname') {
      const nickname=String(form.get('nickname')||'').trim();
      if(!/^[a-zA-Z0-9_][a-zA-Z0-9_-]{2,31}$/.test(nickname)) throw new RangeError('Invalid nickname');
      await database().query(`INSERT INTO treasury.treasury_user_profile (author_subject,nickname)
        VALUES ($1,$2) ON CONFLICT (author_subject) DO UPDATE SET nickname=excluded.nickname,updated_at=now()`,[subject,nickname]);
      return go(res,'/?result=nickname-saved#strategy-lab');
    }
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
      if(existing){const {rows:[prior]}=await database().query('SELECT settings FROM treasury.treasury_strategy_revision WHERE strategy_id=$1 AND revision=$2 AND author_subject=$3',[existing,revision,subject]);if(isExperimental(prior?.settings))throw new RangeError('Experimental preset is immutable');}
      const config = form.get('config')?.trim();
      const settings = validateSettings(config ? JSON.parse(config) : Object.fromEntries(form));
      const {rows:[owner]}=await database().query('SELECT nickname FROM treasury.treasury_user_profile WHERE author_subject=$1',[subject]);
      if(!owner) throw new Error('Owner profile missing');
      const inserted = await database().query(
        `INSERT INTO treasury.treasury_strategy_revision
         (strategy_id, revision, title, thesis, entry_rules, exit_rules, tuning_notes, source_script, settings, author_subject, author_nickname)
         SELECT $1::uuid,$2::int+1,$3,$4,$5,$6,$7,$8,$9,$10,$11
         WHERE $2::int=0 OR EXISTS (
           SELECT 1 FROM treasury.treasury_strategy_revision WHERE strategy_id=$1::uuid AND revision=$2::int AND author_subject=$10
         ) ON CONFLICT DO NOTHING RETURNING revision`,
        [id, revision, title, ...fields, JSON.stringify(settings), subject,owner.nickname],
      );
      return go(res, `/?strategy=${id}&result=${inserted.rowCount ? 'saved' : 'conflict'}`);
    }
    if (action === 'start') {
      const capitalRaw = form.get('capital') || '';
      const mode=form.get('demo_mode')==='auto'?'auto':'manual'; // manual = one or more concurrent strategies.
      const goldBasket=form.get('gold_basket')==='1',goldCandidate=form.get('gold_candidate')||'',perRaw=form.get('budget_per_strategy')||'';
      if(goldCandidate&&!/^GOLD-00[1-5]$/.test(goldCandidate)||goldCandidate&&goldBasket||(goldBasket||goldCandidate)&&mode!=='manual')throw new RangeError('Invalid candidate selection');
      if(perRaw&&(!/^\d{1,10}(\.\d{1,2})?$/.test(perRaw)||Number(perRaw)<100))throw new RangeError('Invalid per-strategy budget');
      const requested=form.getAll('selected_strategies');
      const maxLegs=Math.min(5,Math.max(1,Number(form.get('max_legs')||3)));
      if(!/^\d{1,10}(\.\d{1,2})?$/.test(capitalRaw)||Number(capitalRaw)<100||
        (goldBasket&&Number(capitalRaw)<500)||(!goldBasket&&!goldCandidate&&requested.length<1)||requested.length>20||(goldBasket&&mode!=='manual')||!Number.isInteger(maxLegs))throw new RangeError('Invalid demo allocation');
      let desired=[...new Set(requested.map(v=>String(v)))];
      if(desired.some(v=>!uuid.test(v.split(':')[0])||!Number.isInteger(Number(v.split(':')[1]))||
        Number(v.split(':')[1])<1||v.split(':').length!==2))throw new RangeError('Invalid strategy selection');
      const client=await database().connect();
      try{
        await client.query('BEGIN');
        const walletId=String(form.get('wallet_id')||'');
        const readyWallet=(await loadWallets(client,subject)).find(w=>w.id===walletId&&w.environment==='demo'&&w.feed_ready&&w.wallet&&w.state==='connected');
        if(!readyWallet||readyWallet.wallet.currency!=='USD'||Number(capitalRaw)>Math.min(readyWallet.wallet.balance,readyWallet.wallet.equity,readyWallet.wallet.freeMargin)){
          await client.query('ROLLBACK');return go(res,'/?result=feed-not-ready');
        }
        if(goldBasket||goldCandidate)desired=(await installGoldCandidates(client,subject)).filter(s=>goldBasket||s.settings.candidateId===goldCandidate).map(s=>s.strategy_id+':'+s.revision);
        const {rows:strategies}=await client.query(
          'SELECT DISTINCT ON (strategy_id) strategy_id,revision,title,settings FROM treasury.treasury_strategy_revision WHERE author_subject=$1 ORDER BY strategy_id,revision DESC',[subject]);
        const allowed=desired.map(k=>strategies.find(s=>s.strategy_id+':'+s.revision===k));
        if(allowed.some(x=>!x))throw new RangeError('Selected strategy not found or is not the latest revision');
        if(mode==='auto'&&allowed.some(s=>isExperimental(s.settings)))throw new RangeError('Experimental candidates are manual paper only');
        if(mode==='auto'){const {rows:approved}=await client.query('SELECT strategy_id,revision FROM treasury.strategy_paper_approval WHERE author_subject=$1',[subject]);if(allowed.some(s=>!approved.some(a=>a.strategy_id===s.strategy_id&&a.revision===s.revision)))throw new RangeError('Auto requires approved paper strategies');}
        const count=mode==='auto'?Math.min(maxLegs,allowed.length):allowed.length;
        if(count<1||count>5)throw new RangeError('Limit 5 concurrent strategies');
        if(perRaw&&Math.round(Number(capitalRaw)*100)!==Math.round(Number(perRaw)*100)*count)throw new RangeError('Total budget does not match strategy count');
        let chosen=allowed.slice(0,count),selectionReason='Manual selection';
        if(mode==='auto'){
          const {rows:recent}=await client.query('SELECT bid,ask,tick_at FROM treasury.account_quote_history WHERE connection_id=$1 ORDER BY tick_at DESC LIMIT 60',[walletId]);
          const ticks=recent.reverse().map(r=>({at:new Date(r.tick_at).getTime(),mid:(Number(r.bid)+Number(r.ask))/2}));
          const last=recent[recent.length-1];
          const market=last?{bid:Number(last.bid),ask:Number(last.ask),tickAt:new Date(last.tick_at).getTime(),ticks}:null;
          const ranking=selectAutoStrategy(await loadAutoPool(client,subject,desired),market);
          if(ranking.strategy){
            const selectedCandidates=ranking.candidates.slice(0,count);
            chosen=selectedCandidates.map(c=>c.strategy);
            selectionReason='Auto completed paper evidence / market eligibility / risk';
          }else{chosen=[];selectionReason=ranking.reason;}
        }
        const primary=allowed[0],demoId=randomUUID(),capital=Number(capitalRaw);
        const {rowCount}=await client.query(
          'INSERT INTO treasury.treasury_demo (id,strategy_id,revision,capital_usd,author_subject,mode,selection_reason,pool_ids,max_legs,connection_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING',
          [demoId,primary.strategy_id,primary.revision,capital,subject,mode,selectionReason,JSON.stringify(desired),count,walletId]);
        if(!rowCount)throw new RangeError('Another demo is active');
        const allocation=Math.floor(capital*100/Math.max(1,count))/100;
        const warmup=chosen.some(s=>isExperimental(s.settings))?await loadBrokerWarmup(client,walletId,subject):null;
        for(let slot=0;slot<chosen.length;slot++){
          const selected=chosen[slot],legAllocation=mode==='manual'?(Math.floor(Math.round(capital*100)/count)+(slot<Math.round(capital*100)%count?1:0))/100:allocation;
          await client.query('INSERT INTO treasury.treasury_demo_leg (id,demo_id,strategy_id,revision,allocated_usd,selected_reason,slot_number,paper_state) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
            [randomUUID(),demoId,selected.strategy_id,selected.revision,legAllocation,mode==='auto'?selectionReason:'Manually selected',slot+1,isExperimental(selected.settings)&&warmup?JSON.stringify(seedResearchPaper(selected.settings,legAllocation,warmup)):null]);
        }
        await client.query('COMMIT');
        return go(res,'/?result=started');
      }catch(err){await client.query('ROLLBACK');throw err;}finally{client.release();}
    }
    if (action === 'stop') {
      const id = form.get('demo');
      if (!uuid.test(id || '')) throw new RangeError();
      const client=await database().connect();
      try{await client.query('BEGIN');
        const {rows:[demo]}=await client.query("SELECT * FROM treasury.treasury_demo WHERE id=$1 AND author_subject=$2 AND market_source='live_quote' AND stopped_at IS NULL FOR UPDATE",[id,subject]);
        if(!demo)throw new RangeError('Session not found');
        const {rows:[q]}=await client.query(`SELECT q.bid,q.ask,q.tick_at FROM treasury.account_quote q JOIN treasury.treasury_mt5_connection c ON c.id=q.connection_id JOIN treasury.treasury_mt5_device d ON d.id=c.device_id WHERE c.id=$1 AND c.author_subject=$2 AND c.environment='demo' AND c.status='verified_readonly' AND q.device_id=c.device_id AND d.revoked_at IS NULL AND c.wallet_observed_at>now()-interval '45 seconds' AND q.tick_at>now()-interval '45 seconds'`,[demo.connection_id,subject]);
        await client.query('UPDATE treasury.treasury_demo SET stop_requested_at=now() WHERE id=$1',[id]);
        const done=await stopSession(client,demo,q?{at:new Date(q.tick_at).getTime(),bid:Number(q.bid),ask:Number(q.ask)}:null);
        await client.query('COMMIT');return go(res,done?'/?result=stopped':'/?result=stopping');
      }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
    }
    throw new RangeError();
  } catch (error) {
    return go(res, error instanceof RangeError || error instanceof SyntaxError ? '/?result=invalid' : '/?result=unavailable');
  }
}
