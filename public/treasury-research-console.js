(()=>{
 const root=document.getElementById('research-console');
 if(!root)return;
 const get=id=>document.getElementById(id),tr=value=>window.TreasuryText?.(value)||value;
 const panel=get('ai-assistant-panel'),form=get('node-question');
 const input=form.querySelector('textarea'),send=form.querySelector('button[type="submit"]');
 const transcript=get('node-transcript'),status=get('node-status'),message=get('node-message');
 const model=get('node-model'),timeline=get('node-timeline'),heartbeat=get('node-heartbeat');
 let token='',fetching=false,sending=false,ready=false,lastPoll=0,lastTranscript='',lastTimeline='',current=null,retrying=false;

 function setText(el,value){if(el&&el.textContent!==value)el.textContent=value;}
 function say(value){setText(message,tr(value));}
 function readiness(value){
  ready=value;send.disabled=!ready||sending;
  for(const id of ['ai-delegate-builder','ai-analyze-session'])if(get(id))get(id).disabled=!ready;
  setText(get('ai-builder-readiness'),tr(ready?'Local agent ready · review proposals before saving':'Connect your local research agent to enable AI.'));
 }
 function show(prompt){
  if(panel&&!panel.open){panel.showModal();transcript.scrollTop=transcript.scrollHeight;}
  if(prompt)input.value=prompt;
  input.focus();
  refresh(true);
 }
 get('ai-assistant-open')?.addEventListener('click',()=>show());
 get('ai-assistant-close')?.addEventListener('click',()=>panel.close());
 get('ai-analyze-session')?.addEventListener('click',()=>show('Analyze my current session, losses, market regime and data coverage.'));
 for(const button of root.querySelectorAll('[data-ai-prompt]'))button.onclick=()=>show(button.dataset.aiPrompt);
 window.addEventListener('treasury:delegate-ai',event=>{if(ready)show(event.detail.question);});
 for(const [trigger,target] of [['ai-settings','ai-tools'],['ai-activity','ai-activity-panel']]){
  const button=get(trigger),region=get(target);
  if(!button||!region)continue;
  button.onclick=()=>{
   const open=region.hidden;
   for(const [other,section] of [['ai-settings','ai-tools'],['ai-activity','ai-activity-panel']]){
    get(section).hidden=section!==target||!open;
    get(other).setAttribute('aria-expanded',String(other===trigger&&open));
   }
   if(open&&target==='ai-activity-panel')renderActivity();
  };
 }

 async function api(body){
  const response=await fetch('/api/workspace?research_console=1',{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Research console unavailable');
  return result;
 }
 function activeJob(data){
  return [data?.background?.latest,...(data?.jobs??[])].find(job=>['queued','running'].includes(job?.status));
 }
 function renderStatus(){
  const node=current?.node,job=activeJob(current);
  let state='checking',label='Connecting';
  if(retrying){state='offline';label='Retrying connection';}
  else if(job?.status==='running'){state='working';label=node?.online?'Processing':'Waiting on agent';}
  else if(job?.status==='queued'){state='working';label='Queued';}
  else if(node?.online){state='online';label='Online';}
  else if(current){state='offline';label=node?.expired&&!node.revoked?'Pairing expired':node?.trusted&&!node.revoked?'Trusted device · offline':node&&!node.revoked?'Waiting for agent':'Disconnected';}
  status.dataset.state=state;
  setText(status,tr(label)+(!model&&node?.model?' · '+node.model:''));
  if(model){
   model.hidden=!node?.model;
   setText(model,node?.model||'');
   model.title=tr('Model last reported by the local agent');
  }
  setText(get('menu-ai-state'),tr(label));
  readiness(!retrying&&!!node?.online&&!job);
 }
 function elapsed(at){
  const duration=Math.max(0,Math.floor((Date.now()-Date.parse(at))/1000));
  return Number.isFinite(duration)?duration<60?duration+'s':Math.floor(duration/60)+'m '+duration%60+'s':'';
 }
 function renderActivity(){
  if(!timeline||get('ai-activity-panel').hidden)return;
  const node=current?.node,job=activeJob(current),last=node?.lastSeenAt;
  const elapsedLabel=elapsed(job?.started_at??job?.created_at??job?.createdAt);
  const statusParts=[last?tr('Last heartbeat')+' '+elapsed(last)+' '+tr('ago'):tr('No heartbeat received'),job&&elapsedLabel?tr('Current request')+' '+elapsedLabel:''];
  setText(heartbeat,statusParts.filter(Boolean).join(' · '));
  const events=[];
  if(last)events.push({at:last,label:tr('Heartbeat received')+(node.model?' · '+node.model:'')});
  for(const item of (current?.jobs??[]).slice(0,4)){
   if(item.created_at)events.push({at:item.created_at,label:'Question queued'});
   if(item.started_at)events.push({at:item.started_at,label:'Agent picked up question'});
   if(item.finished_at)events.push({at:item.finished_at,label:item.status==='completed'?'Answer received':item.status==='cancelled'?'Question cancelled':'Question failed'});
  }
  const hourly=current?.background?.latest;
  if(hourly?.createdAt)events.push({at:hourly.finishedAt||hourly.createdAt,label:'Hourly brief · '+tr(hourly.status)});
  events.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const recent=events.slice(0,9);
  const fingerprint=JSON.stringify(recent);
  if(fingerprint===lastTimeline)return;
  lastTimeline=fingerprint;
  timeline.replaceChildren(...recent.map(event=>{
   const item=document.createElement('li'),time=document.createElement('time');
   time.dateTime=event.at;
   time.textContent=new Date(event.at).toLocaleTimeString();
   item.append(time,document.createTextNode(tr(event.label)));
   return item;
  }));
 }
 function renderTranscript(jobs){
  const fingerprint=JSON.stringify(jobs);
  if(fingerprint===lastTranscript)return;
  lastTranscript=fingerprint;
  const atEnd=transcript.scrollHeight-transcript.scrollTop-transcript.clientHeight<80;
  const fragment=document.createDocumentFragment();
  for(const job of (panel?[...jobs].reverse():jobs)){
   const card=document.createElement('article'),title=document.createElement('strong'),meta=document.createElement('small'),answer=document.createElement('pre');
   title.className='ai-chat-question';
   answer.className='ai-chat-answer';
   card.dataset.status=job.status;
   title.textContent=job.question;
   meta.textContent=tr(job.status)+' · '+new Date(job.finished_at||job.created_at).toLocaleTimeString();
   answer.textContent=job.result||tr(job.status==='running'?'Waiting for the local agent':'Waiting for result');
   card.append(title,meta,answer);
   if(panel&&job.status==='completed'&&job.result){
    const button=document.createElement('button');
    button.className='ai-copy-proposal';button.type='button';button.textContent=tr('Copy to Strategy Builder');
    button.onclick=()=>{
     if(!confirm(tr('Append this unverified AI proposal to the current editor? It will not be saved automatically.')))return;
     window.dispatchEvent(new CustomEvent('treasury:ai-proposal',{detail:{text:job.result}}));panel.close();
    };
    card.append(button);
   }
   fragment.append(card);
  }
  transcript.replaceChildren(fragment);
  if(panel&&atEnd)transcript.scrollTop=transcript.scrollHeight;
 }
 async function refresh(force=true){
  if(fetching||document.hidden)return;
  if(!force&&panel&&!panel.open&&Date.now()-lastPoll<15000)return;
  fetching=true;lastPoll=Date.now();
  try{
   current=await api();retrying=false;
   const node=current.node;
   window.dispatchEvent(new CustomEvent('treasury:ai-background',{detail:{...current.background,online:node?.online===true}}));
   renderStatus();renderTranscript(current.jobs??[]);renderActivity();
   if((node?.online||node?.expired||node?.revoked)&&get('node-code')){token='';get('node-code').hidden=true;get('node-code-value').textContent='';}
  }catch{retrying=true;renderStatus();renderActivity();}
  finally{fetching=false;}
 }

 if(get('node-pair'))get('node-pair').onclick=async()=>{
  if(!confirm(tr('Generate a new code? This replaces your previous AI pairing.')))return;
  try{
   const result=await api({action:'pair',remember:!!get('node-remember')?.checked,protocol:2});
   token=result.token;get('node-code-value').textContent=token;get('node-code').hidden=false;
   say(result.trustRequested?'One-time code expires in 10 minutes. Use the latest launcher.':'Connection code created. Paste into the terminal.');await refresh();
  }catch(error){say(error.message);}
 };
 if(get('node-copy'))get('node-copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(token);say('Code copied');}
  catch{say('Copy the displayed code manually');}
 };
 if(get('node-disconnect'))get('node-disconnect').onclick=async()=>{
  try{await api({action:'disconnect'});token='';get('node-code').hidden=true;get('node-code-value').textContent='';await refresh();}
  catch(error){say(error.message);}
 };
 if(panel)input.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&ready&&!sending&&input.value.trim()){
   event.preventDefault();form.requestSubmit(send);
  }
 });
 form.onsubmit=async event=>{
  event.preventDefault();
  if(sending||!ready||!input.value.trim())return;
  sending=true;send.disabled=true;
  try{
   await api({action:'ask',question:input.value});input.value='';say('');
   readiness(false);
   if(panel)transcript.scrollTop=transcript.scrollHeight;
   await refresh();
  }catch(error){say(error.message);}
  finally{sending=false;send.disabled=!ready;}
 };
 if(get('agent-model-table'))fetch('/treasury-agent-models.json').then(response=>response.json()).then(result=>{
  const body=get('agent-model-table').tBodies[0];
  for(const profile of result.profiles){
   const row=body.insertRow();
   for(const value of [profile.id,profile.model,profile.downloadGB,profile.minRamGB,profile.minDiskGB])row.insertCell().textContent=value;
  }
 }).catch(()=>{});
 window.addEventListener('treasury:local-connect',()=>refresh());
 readiness(false);refresh();setInterval(()=>refresh(false),5000);
 if(panel)setInterval(renderActivity,1000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
})();
