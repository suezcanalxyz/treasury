(() => {
 const list=document.getElementById('market-news-list');
 const button=document.getElementById('market-news-refresh');
 const state=document.getElementById('news-source-status');
 if(!list)return;
 let busy=false,authExpired=false,paused=false,interactingUntil=0;
 const topicLabels=new Set(['Rates','Macro','USD','Gold','Risk']);
 const addText=(parent,tag,className,content)=>{
  const item=document.createElement(tag);item.className=className;item.textContent=String(content||'');parent.append(item);return item;
 };
 function updateAges(){
  const lang=document.documentElement.lang==='aeb'?'ar-TN':'en';
  const format=new Intl.RelativeTimeFormat(lang,{numeric:'auto',style:'short'});
  for(const node of list.querySelectorAll('time[datetime]')){
   const t=Date.parse(node.dateTime);if(!Number.isFinite(t))continue;
   const seconds=Math.max(0,Math.floor((Date.now()-t)/1000));
   node.textContent=seconds<60?format.format(-seconds,'second'):seconds<3600?format.format(-Math.floor(seconds/60),'minute'):seconds<86400?format.format(-Math.floor(seconds/3600),'hour'):format.format(-Math.floor(seconds/86400),'day');
  }
 }
 function render(items){
  if(!Array.isArray(items)||!items.length){list.replaceChildren();addText(list,'span','news-empty','News unavailable · refresh later');return;}
  const fragment=document.createDocumentFragment();
  for(const entry of items.slice(0,10)){
   let url;try{url=new URL(entry.url);}catch{continue;}
   if(url.protocol!=='https:'||!['news.google.com','www.federalreserve.gov','www.ecb.europa.eu'].includes(url.hostname))continue;
   const a=document.createElement('a');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';a.className='news-item';
   addText(a,'span','news-topic',topicLabels.has(entry.topic)?entry.topic:'Macro');
   addText(a,'span','news-title',entry.title);
   addText(a,'span','news-source',entry.source);
   const date=new Date(entry.publishedAt);
   if(Number.isFinite(date.getTime())){const time=addText(a,'time','','');time.dateTime=date.toISOString();time.title=date.toISOString();}
   fragment.append(a);
  }
  const previous=list.scrollLeft;list.replaceChildren(fragment);list.scrollLeft=Math.min(previous,Math.max(0,list.scrollWidth-list.clientWidth));updateAges();
 }
 async function refresh(){
  if(busy||authExpired||document.hidden)return;
  busy=true;if(button)button.disabled=true;
  try{
   const response=await fetch('/api/gold/news',{credentials:'same-origin',cache:'no-store',
      headers:{Accept:'application/json'}});
   if(response.status===401){authExpired=true;throw Error('auth_required');}
   if(!response.ok)throw Error('feed_unavailable');
   const data=await response.json();
   if(!data.ok)throw Error('feed_unavailable');
   render(data.items);
   if(state)state.textContent=data.stale?'DELAYED':'UPDATED';
  }catch{
   if(state)state.textContent=authExpired?'SIGN IN':'OFFLINE';
  }finally{busy=false;if(button)button.disabled=false;}
 }
 button?.addEventListener('click',refresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 list.addEventListener('pointerenter',()=>{paused=true;});
 list.addEventListener('pointerleave',()=>{paused=false;});
 list.addEventListener('focusin',()=>{paused=true;});list.addEventListener('focusout',()=>{paused=false;});
 for(const event of ['pointerdown','touchstart','wheel'])list.addEventListener(event,()=>{interactingUntil=Date.now()+8000;},{passive:true});
 window.setInterval(()=>{if(document.hidden||paused||Date.now()<interactingUntil||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const limit=list.scrollWidth-list.clientWidth;if(limit>2)list.scrollLeft=list.scrollLeft>=limit-1?0:list.scrollLeft+1;},40);
 window.setInterval(updateAges,15000);window.addEventListener('treasury:language',updateAges);updateAges();
 window.setInterval(refresh,60000);refresh();
})();
