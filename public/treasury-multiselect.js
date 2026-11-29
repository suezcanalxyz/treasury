(()=>{
 const refresh=root=>{
  for(const box of root.querySelectorAll('[data-multi]')){
   const inputs=[...box.querySelectorAll('input[type="checkbox"]')],selected=inputs.filter(x=>x.checked),max=Number(box.dataset.max)||inputs.length;
   for(const x of inputs)x.disabled=!x.checked&&selected.length>=max;
   const summary=box.querySelector('[data-multi-summary]');
   summary.textContent=selected.length?selected.map(x=>x.closest('label')?.querySelector('span')?.textContent||x.value).join(' · '):box.dataset.multi==='timeframes'?'Choose up to 3':'Select methods';
  }
 };
 window.TreasuryMultiRefresh=refresh;
 document.addEventListener('change',e=>{const box=e.target.closest?.('[data-multi]');if(box)refresh(box.parentElement);});
 document.addEventListener('click',e=>{for(const box of document.querySelectorAll('[data-multi][open]'))if(!box.contains(e.target))box.open=false;});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const box of document.querySelectorAll('[data-multi][open]')){box.open=false;box.querySelector('summary')?.focus();}});
 refresh(document);
})();
