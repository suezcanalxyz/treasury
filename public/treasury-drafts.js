document.getElementById('add-draft-variable')?.addEventListener('click',()=>{const next=document.querySelector('[data-variable-row][hidden]');if(next){next.hidden=false;next.querySelector('input')?.focus();}if(!document.querySelector('[data-variable-row][hidden]'))document.getElementById('add-draft-variable').disabled=true;});
;(()=>{
 const root=document.getElementById('strategy-conversation');if(!root)return;
 const form=document.getElementById('conversation-form'),messages=document.getElementById('conversation-messages'),status=document.getElementById('conversation-status'),sendStatus=document.getElementById('conversation-send-status'),submit=form.querySelector('button[type=submit]'),input=form.elements.request;
 let busy=false,sending=false,signature='',revisionChanged=false;
 const labels={queued:'Queued',processing:'Research in progress',answered:'Answered',failed:'Research failed — contact the administrator'};
 function text(tag,value,cls){const node=document.createElement(tag);node.textContent=value;if(cls)node.className=cls;return node;}
 function render(data){
  const next=JSON.stringify(data.messages),pending=data.messages.filter(x=>x.state==='queued'||x.state==='processing').length;
  revisionChanged=String(data.revision)!==root.dataset.revision;
  submit.disabled=sending||revisionChanged||pending>=5;
  status.textContent=revisionChanged?'New strategy revision — reload to review':pending?pending+' pending · automatically checked':'Up to date';
  if(revisionChanged)sendStatus.textContent='The strategy has changed. Copy any unsent text and reload before continuing.';
  if(next===signature)return;
  const nearBottom=messages.scrollHeight-messages.scrollTop-messages.clientHeight<80||!signature;
  signature=next;messages.replaceChildren();
  if(!data.messages.length)messages.append(text('p','No conversation yet. Describe your setup or ask a question.','muted'));
  for(const item of data.messages){
   const turn=document.createElement('div');turn.className='conversation-turn';
   if(item.request){turn.append(text('small','You · r'+item.source_revision,'conversation-meta'),text('p',item.request,'conversation-bubble conversation-user'));}
   if(item.reply){turn.append(text('small','Treasury Research · r'+item.source_revision,'conversation-meta'),text('p',item.reply,'conversation-bubble conversation-agent'));}
   const label=labels[item.state]||'Unknown status';const when=new Date(item.updated_at||item.created_at);turn.append(text('small',label+' · '+(Number.isFinite(when.getTime())?when.toLocaleString():''),'conversation-meta'));
   messages.append(turn);
  }
  if(nearBottom)messages.scrollTop=messages.scrollHeight;
 }
 async function refresh(){
  if(busy||document.hidden)return;busy=true;
  try{
   const response=await fetch('/api/gold/drafts?thread=1&id='+encodeURIComponent(root.dataset.draft),{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   if(!response.ok)throw Error('Conversation unavailable');
   render(await response.json());
  }catch{status.textContent='Connection interrupted · saved messages remain available';}
  finally{busy=false;}
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(sending||revisionChanged||!form.reportValidity())return;
  sending=true;submit.disabled=true;sendStatus.textContent='Saving…';
  try{
   const response=await fetch(form.action,{method:'POST',credentials:'same-origin',headers:{Accept:'application/json'},body:new URLSearchParams(new FormData(form))});
   if(!response.ok){if(response.status===409)throw Error('Strategy revision changed or queue full. Reload or wait for research. Your text is retained.');throw Error('Unable to save. Your text is retained.');}
   const data=await response.json();if(!data.id)throw Error('Save not confirmed. Your text is retained.');
   input.value='';form.elements.requestId.value=crypto.randomUUID();sendStatus.textContent='Saved · queued for central research';signature='';
  }catch(e){sendStatus.textContent=e.message;}finally{sending=false;submit.disabled=revisionChanged;await refresh();}
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 window.addEventListener('online',refresh);
 refresh();setInterval(refresh,15000);
})();
