(()=>{const installerCommand = `& {
    $ErrorActionPreference = "Stop"
    $Setup = Join-Path $env:TEMP ("TreasuryConnect-" + [guid]::NewGuid() + ".ps1")
    Invoke-WebRequest -Uri "https://treasury.suezcanal.xyz/treasury-connect-v3.9.ps1" -OutFile $Setup -UseBasicParsing
    if ((Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower() -ne "68fc1d58760452a63b0e2871aa8c1fd8b021d7ca6e1b35b42605a9147a9db485") { throw "Installer integrity check failed." }
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Setup
  }`;
const agentCommand = `& {
 $ErrorActionPreference = "Stop"
 $Setup = Join-Path $env:TEMP ("TreasuryResearch-" + [guid]::NewGuid() + ".ps1")
 Invoke-WebRequest -UseBasicParsing -Uri "https://treasury.suezcanal.xyz/treasury-research-agent-v0.12.ps1" -OutFile $Setup
 if ((Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower() -ne "e59a9456cfb38b3e7c8f57aed53e6346bf31a6f34b1fb82704c533c4c17e3360") { throw "Research installer integrity check failed." }
 notepad.exe $Setup
 if ((Read-Host "Review the script. Type RUN to start setup") -ceq "RUN") { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Setup }
}`;
const wizardCommand = `& {
 $ErrorActionPreference = "Stop"
 $Setup = Join-Path $env:TEMP ("TreasurySetup-" + [guid]::NewGuid() + ".ps1")
 Invoke-WebRequest -UseBasicParsing -Uri "https://treasury.suezcanal.xyz/treasury-setup-center.ps1" -OutFile $Setup
 if ((Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower() -ne "f07b2d9355439400a606258d8ebb09c592804b1611338fb6544c96e23858d6f3") { throw "Setup Center integrity check failed." }
 & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Setup
}`;
window.TreasurySetup=Object.freeze({connectorCommand:installerCommand,agentCommand,wizardCommand});
const tr=s=>window.TreasuryText?.(s)||s;
for(const button of document.querySelectorAll('[data-copy-setup]'))button.addEventListener('click',async()=>{const cmd=button.dataset.copySetup==='wizard'?wizardCommand:button.dataset.copySetup==='connect'?installerCommand:agentCommand;const out=document.getElementById(button.dataset.output);try{await navigator.clipboard.writeText(cmd);out.textContent=tr('Copied. Paste into Windows PowerShell.');}catch{const input=document.createElement('textarea');input.readOnly=true;input.value=cmd;out.replaceChildren(input);input.select();}});
for(const button of document.querySelectorAll('[data-guide-pair]'))button.addEventListener('click',async()=>{const out=document.getElementById(button.dataset.output),agent=button.dataset.guidePair==='agent';button.disabled=true;out.textContent=tr('Creating connection code');try{if(agent&&!confirm(tr('Replace the existing research agent connection?'))){out.textContent='';return;}const r=await fetch(agent?'/api/workspace?research_console=1':'/api/gold/device',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:agent?'pair':'create'})});const j=await r.json();if(!r.ok)throw Error(r.status===401||r.status===403?'Sign in to Treasury first.':'Pairing unavailable. Try again.');const field=document.createElement('input');field.readOnly=true;field.value=agent?j.token:j.code;field.setAttribute('aria-label','Temporary connection code');const copy=document.createElement('button');copy.type='button';copy.textContent=tr('Copy code');copy.onclick=async()=>{try{await navigator.clipboard.writeText(field.value);copy.textContent=tr('Copied');}catch{field.select();}};const msg=document.createElement('p');msg.textContent=tr(agent?'Paste into the research terminal. Expires in two hours.':'Paste into Treasury Connect. Expires in ten minutes.');out.replaceChildren(field,copy,msg);field.select();}catch(e){out.textContent=tr(e.message);}finally{button.disabled=false;}});
})();