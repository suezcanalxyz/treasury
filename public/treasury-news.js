(() => {
 const list=document.getElementById('market-news-list');
 const button=document.getElementById('market-news-refresh');
 const state=document.getElementById('news-source-status');
 if(!list)return;
 let busy=false,authExpired=false;
 const topicLabels=new Set(['Rates','Macro','USD','Gold','Risk']);
 const addText=(parent,tag,className,content)=>{
  const item=document.createElement(tag);item.className=className;item.textContent=String(content||'');parent.append(item);return item;
 };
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
   if(Number.isFinite(date.getTime()))addText(a,'time','',date.toISOString().slice(11,16)+' UTC');
   fragment.append(a);
  }
  list.replaceChildren(fragment);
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
 window.setInterval(refresh,180000);
})();
