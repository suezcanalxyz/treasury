(() => {
 const install=document.getElementById('mobile-install'),help=document.getElementById('mobile-install-help'),status=document.getElementById('mobile-network');
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/treasury-sw.js',{scope:'/'}).catch(()=>{if(status)status.textContent='Offline tools unavailable until installation succeeds.';});
 const network=()=>{if(status)status.textContent=navigator.onLine?'Network available. Sign in for private workspace data.':'Offline. Only local tools are available.';};
 network();window.addEventListener('online',network);window.addEventListener('offline',network);
 let prompt=null;
 window.addEventListener('beforeinstallprompt',event=>{if(!install)return;event.preventDefault();prompt=event;install.hidden=false;});
 install?.addEventListener('click',async()=>{if(!prompt)return;const p=prompt;prompt=null;install.hidden=true;try{await p.prompt();}catch{if(help)help.hidden=false;}});
 window.addEventListener('appinstalled',()=>{if(install)install.hidden=true;if(help)help.textContent='Treasury is installed.';});
 if(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true){if(install)install.hidden=true;if(help)help.textContent='Treasury is running from your Home Screen.';}
})();
