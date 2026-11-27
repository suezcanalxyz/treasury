(()=>{
 const root=document.getElementById('account-scope');
 if(!root)return;
 const options=document.getElementById('account-scope-options');
 const summary=document.querySelector('#account-scope-custom summary');
 const buttons=[...root.querySelectorAll('[data-account-scope]')];
 const tr=text=>window.TreasuryText?.(text)||text;
 let mode='mine',viewer=null,signature='';
 const accounts=new Map(),selection=new Set();
 const matches=author=>mode==='all'||(mode==='mine'?Boolean(viewer)&&author?.id===viewer.id:selection.has(author?.id));
 const changed=()=>window.dispatchEvent(new CustomEvent('treasury:account-scope'));
 function refresh(){
  root.hidden=!viewer;
  for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.accountScope===mode));
  summary.textContent=mode==='custom'?tr('Selected accounts')+' · '+selection.size:tr('Select accounts');
  const next=JSON.stringify([mode,viewer,document.documentElement.lang,[...accounts],[...selection]]);
  if(next===signature)return;
  signature=next;options.replaceChildren();
  const sorted=[...accounts.values()].sort((a,b)=>Number(b.id===viewer?.id)-Number(a.id===viewer?.id)||a.name.localeCompare(b.name));
  for(const account of sorted){
   const label=document.createElement('label'),input=document.createElement('input');
   input.type='checkbox';input.checked=mode==='all'||(mode==='mine'?account.id===viewer?.id:selection.has(account.id));
   input.onchange=()=>{
    if(mode!=='custom'){
     selection.clear();
     if(mode==='mine'&&viewer)selection.add(viewer.id);
     if(mode==='all')for(const id of accounts.keys())selection.add(id);
    }
    mode='custom';if(input.checked)selection.add(account.id);else selection.delete(account.id);
    refresh();options.querySelectorAll('input')[sorted.indexOf(account)]?.focus();changed();
   };
   label.append(input,document.createTextNode(account.name));options.append(label);
  }
 }
 for(const button of buttons)button.onclick=()=>{mode=button.dataset.accountScope;refresh();changed();};
 window.addEventListener('treasury:language',refresh);
 window.TreasuryAccountScope={matches,viewer:()=>viewer,register(nextViewer,entries=[]){
  const first=!viewer&&nextViewer;
  if(nextViewer){viewer=nextViewer;accounts.set(viewer.id,viewer);}
  for(const account of entries)if(account&&typeof account.id==='string')accounts.set(account.id,account);
  refresh();if(first)changed();
 }};
})();
