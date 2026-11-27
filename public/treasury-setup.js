(()=>{const installerCommand = `& {
    $ErrorActionPreference = "Stop"
    $Setup = Join-Path $env:TEMP ("TreasuryConnect-" + [guid]::NewGuid() + ".ps1")
    Invoke-WebRequest -Uri "https://treasury.suezcanal.xyz/treasury-connect-v3.7.ps1" -OutFile $Setup -UseBasicParsing
    if ((Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower() -ne "4e10d04f8dcb9552a5e0b9e19e3a854979a6119a970f8e856614f20b049d2233") { throw "Installer integrity check failed." }
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Setup
  }`;
const agentCommand = `& {
 $ErrorActionPreference = "Stop"
 $Setup = Join-Path $env:TEMP ("TreasuryResearch-" + [guid]::NewGuid() + ".ps1")
 Invoke-WebRequest -UseBasicParsing -Uri "https://treasury.suezcanal.xyz/treasury-research-agent-v0.6.ps1" -OutFile $Setup
 if ((Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower() -ne "3336ddb164258106146ab8d5c6431306dc6a76829275e9167dd21a2cd893f499") { throw "Research installer integrity check failed." }
 notepad.exe $Setup
 if ((Read-Host "Review the script. Type RUN to start setup") -ceq "RUN") { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Setup }
}`;
const wizardCommand = `& {
 $ErrorActionPreference = "Stop"
 $Setup = Join-Path $env:TEMP ("TreasurySetup-" + [guid]::NewGuid() + ".ps1")
 Invoke-WebRequest -UseBasicParsing -Uri "https://treasury.suezcanal.xyz/treasury-setup-center.ps1" -OutFile $Setup
 if ((Get-FileHash $Setup -Algorithm SHA256).Hash.ToLower() -ne "29815b7db8a139a262142f170319c92c93033ab11ec36a428df57687c5eb3adb") { throw "Setup Center integrity check failed." }
 & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Setup
}`;
window.TreasurySetup=Object.freeze({connectorCommand:installerCommand,agentCommand,wizardCommand});
const tr=s=>window.TreasuryText?.(s)||s;
for(const button of document.querySelectorAll('[data-copy-setup]'))button.addEventListener('click',async()=>{const cmd=button.dataset.copySetup==='wizard'?wizardCommand:button.dataset.copySetup==='connect'?installerCommand:agentCommand;const out=document.getElementById(button.dataset.output);try{await navigator.clipboard.writeText(cmd);out.textContent=tr('Copied. Paste into Windows PowerShell.');}catch{const input=document.createElement('textarea');input.readOnly=true;input.value=cmd;out.replaceChildren(input);input.select();}});
for(const button of document.querySelectorAll('[data-guide-pair]'))button.addEventListener('click',async()=>{const out=document.getElementById(button.dataset.output),agent=button.dataset.guidePair==='agent';button.disabled=true;out.textContent=tr('Creating connection code');try{if(agent&&!confirm(tr('Replace the existing research agent connection?'))){out.textContent='';return;}const r=await fetch(agent?'/api/workspace?research_console=1':'/api/gold/device',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:agent?'pair':'create'})});const j=await r.json();if(!r.ok)throw Error(r.status===401||r.status===403?'Sign in to Treasury first.':'Pairing unavailable. Try again.');const field=document.createElement('input');field.readOnly=true;field.value=agent?j.token:j.code;field.setAttribute('aria-label','Temporary connection code');const copy=document.createElement('button');copy.type='button';copy.textContent=tr('Copy code');copy.onclick=async()=>{try{await navigator.clipboard.writeText(field.value);copy.textContent=tr('Copied');}catch{field.select();}};const msg=document.createElement('p');msg.textContent=tr(agent?'Paste into the research terminal. Expires in two hours.':'Paste into Treasury Connect. Expires in ten minutes.');out.replaceChildren(field,copy,msg);field.select();}catch(e){out.textContent=tr(e.message);}finally{button.disabled=false;}});
})();