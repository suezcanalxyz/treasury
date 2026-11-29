(()=>{
 const center=document.querySelector('.center[data-workspace-view]');
 if(!center)return;
 const update=()=>{
  document.body.dataset.treasuryView=center.dataset.workspaceView;
  for(const a of document.querySelectorAll('[data-mobile-view]')){
   const selected=a.dataset.mobileView===(center.dataset.workspaceView==='strategy'?(document.body.dataset.libraryTab==='all'?'library':'builder'):'chart');
   if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
 };
 window.addEventListener('treasury:workspace-view',update);
 window.addEventListener('treasury:library-tab',update);
 update();
})();
