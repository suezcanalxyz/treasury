# Treasury Setup Center v0.1. Windows x64, current user, local browser only.
param([switch]$SelfTest)
$ErrorActionPreference='Stop'
if($env:OS -ne 'Windows_NT' -or $env:PROCESSOR_ARCHITECTURE -ne 'AMD64'){throw 'Windows x64 required'}
$base='https://treasury.suezcanal.xyz'
$root=Join-Path $env:LOCALAPPDATA 'TreasurySetupCenter'
New-Item -ItemType Directory -Path $root -Force | Out-Null
$profiles=@(
 @{name='qwen3:0.6b';download=.523;disk=3;ram=6;freeRam=2},
 @{name='qwen3:1.7b';download=1.4;disk=5;ram=8;freeRam=3},
 @{name='qwen3:4b';download=2.5;disk=7;ram=12;freeRam=5},
 @{name='qwen3.5:4b';download=4;disk=9;ram=16;freeRam=7},
 @{name='qwen3.5:9b';download=7.6;disk=15;ram=24;freeRam=11}
)
function New-Secret {
 $bytes=New-Object byte[] 32
 $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
 try{$rng.GetBytes($bytes);return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')}finally{$rng.Dispose()}
}
function Valid-Model($name){return ($name -is [string] -and $name -match '^[A-Za-z0-9][A-Za-z0-9._/-]{0,100}:[A-Za-z0-9][A-Za-z0-9._-]{0,50}$' -and $name -notmatch 'embed|rerank')}
function Scan {
 $os=Get-CimInstance Win32_OperatingSystem
 $ram=[Math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB,1)
 $free=[Math]::Round($os.FreePhysicalMemory/1MB,1)
 $modelDir=if($env:OLLAMA_MODELS){$env:OLLAMA_MODELS}else{Join-Path $env:USERPROFILE '.ollama\models'}
 $disk=[Math]::Round((Get-PSDrive -Name ([IO.Path]::GetPathRoot([IO.Path]::GetFullPath($modelDir)).TrimEnd('\').TrimEnd(':'))).Free/1GB,1)
 $sysdisk=[Math]::Round((Get-PSDrive -Name ([IO.Path]::GetPathRoot($root).TrimEnd('\').TrimEnd(':'))).Free/1GB,1)
 $open=Get-Command opencode -ErrorAction SilentlyContinue
 $managed=Join-Path $env:LOCALAPPDATA 'TreasuryResearchAgent\opencode-2.2.6\opencode.exe'
 if(Test-Path -LiteralPath $managed){$open=Get-Command $managed}
 $version=$null
 if($open){try{$v=(& $open.Source --version | Out-String).Trim();if($v -match '(?<!\d)(2\.\d+\.\d+)(?!\d)' -and [version]$Matches[1] -ge [version]'2.2.6'){$version=$Matches[1]}}catch{}}
 $ollama=Get-Command ollama -ErrorAction SilentlyContinue
 $candidate=Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
 if(-not $ollama -and (Test-Path -LiteralPath $candidate)){$ollama=Get-Command $candidate}
 $inventory=@();$online=$false
 try{$j=Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 3;$inventory=@($j.models | Where-Object {$_});$online=$true}catch{}
 $models=@()
 foreach($p in $profiles){
  $found=@($inventory|Where-Object {$_.name -eq $p.name})
  $models+=@{name=$p.name;installed=($found.Count -gt 0);download=if($found.Count){0}else{$p.download};size=if($found.Count){[Math]::Round($found[0].size/1GB,2)}else{$p.download};eligible=($ram -ge $p.ram -and $free -ge $p.freeRam -and ($found.Count -gt 0 -or $disk -ge $p.disk));minRam=$p.ram;experimental=$false}
 }
 foreach($m in $inventory){
  if($profiles.name -contains $m.name){continue}
  $gb=[double]$m.size/1GB;$min=[Math]::Ceiling(4+1.7*$gb)
  $models+=@{name=[string]$m.name;installed=$true;download=0;size=[Math]::Round($gb,2);eligible=((Valid-Model $m.name) -and $gb -gt 0 -and $ram -ge $min -and $free -ge [Math]::Ceiling(1+1.4*$gb));minRam=$min;experimental=$true}
 }
 $recommended=@($models|Where-Object {$_.installed -and $_.eligible -and -not $_.experimental}|Sort-Object size|Select-Object -Last 1)
 if(-not $recommended.Count){$recommended=@($models|Where-Object {$_.eligible -and -not $_.experimental}|Sort-Object size|Select-Object -Last 1)}
 $py=Join-Path $env:LOCALAPPDATA 'Suez\TreasuryConnect\venv\Scripts\python.exe'
 $launcher=Join-Path $env:LOCALAPPDATA 'Suez\TreasuryConnect\mt5_start.py'
 $coreReady=(Test-Path -LiteralPath $py) -and (Test-Path -LiteralPath $launcher)
 return @{ram=$ram;freeRam=$free;disk=$disk;systemDisk=$sysdisk;cpu=@(Get-CimInstance Win32_Processor|Select-Object -ExpandProperty Name);gpu=@(Get-CimInstance Win32_VideoController|Select-Object -ExpandProperty Name);mt5Running=(@(Get-Process terminal64 -ErrorAction SilentlyContinue).Count -gt 0);coreReady=$coreReady;pythonLauncher=[bool](Get-Command py.exe -ErrorAction SilentlyContinue);winget=[bool](Get-Command winget -ErrorAction SilentlyContinue);openCode=$version;ollama=[bool]$ollama;ollamaOnline=$online;models=$models;recommended=if($recommended.Count){$recommended[0].name}else{$null}}
}
$packages=@{
 core=@{file='treasury-connect-v3.8.ps1';hash='257df337b0964a0bbbd156264f6fb8b2e1893ac7a0c623156873f5f2fb3d7844'}
 agent=@{file='treasury-research-agent-v0.5.ps1';hash='d4f6fd5ae78429282e4cbcbf34dec9ebef634af2f423083570422ca07ecac0b3'}
}
function Get-Package($kind){
 $p=$packages[$kind];$path=Join-Path $root $p.file
 if(-not (Test-Path -LiteralPath $path) -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $p.hash){
  $temp=Join-Path $root ([guid]::NewGuid().ToString('N')+'.download')
  try{Invoke-WebRequest -UseBasicParsing -Uri "$base/$($p.file)" -OutFile $temp -TimeoutSec 120
   if((Get-FileHash -LiteralPath $temp -Algorithm SHA256).Hash.ToLowerInvariant() -ne $p.hash){throw 'Package checksum mismatch'}
   Move-Item -LiteralPath $temp -Destination $path -Force
  }finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Force}}
 }
 return $path
}
$token=New-Secret
$listener=New-Object System.Net.HttpListener
$listener.IgnoreWriteExceptions=$true
$port=0
for($i=0;$i -lt 12;$i++){
 $port=Get-Random -Minimum 49152 -Maximum 65535
 $listener.Prefixes.Clear();$listener.Prefixes.Add("http://127.0.0.1:$port/")
 try{$listener.Start();break}catch{}
}
if(-not $listener.IsListening){throw 'Local HTTP listener could not bind. No firewall or admin changes made. Use the manual setup guide.'}
$origin="http://127.0.0.1:$port"
if($SelfTest){try{if(-not (Valid-Model 'qwen3:4b') -or (Valid-Model 'x;cmd:1') -or (Valid-Model 'nomic-embed-text:latest')){throw 'Model guard failed'};Write-Host 'Loopback listener and model guard passed'}finally{$listener.Close()};return}
$html=@'
<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Treasury · Setup Center</title><style>
:root{color-scheme:dark;font:14px system-ui;background:#10171b;color:#e7eeeb}*{box-sizing:border-box}body{margin:0}main{max-width:1000px;margin:auto;padding:32px 22px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #39494e;padding-bottom:20px}small{color:#a7b7b5}h1{font-size:29px;margin:8px 0}h2{font-size:18px;margin:0 0 12px}section{background:#172126;border:1px solid #35454b;border-radius:9px;padding:20px;margin-top:16px}p{line-height:1.55;color:#c0cdca}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:9px}.metric{background:#10191d;padding:12px;border-radius:6px}.metric strong{display:block;margin-top:7px;font-size:21px}.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}button,a.action{font:inherit;padding:10px 13px;border:1px solid #485b60;border-radius:5px;background:#223036;color:#eceddf;cursor:pointer;text-decoration:none}button.primary{background:#d9b969;color:#152025;border:0;font-weight:700}button:disabled{opacity:.4;cursor:not-allowed}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px;border-bottom:1px solid #35454b}th{font-size:11px;color:#a8b8b5}tr:has(input:checked){background:#2b332c}input{accent-color:#d9b969}.scroll{overflow:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#10191d;padding:12px;border-radius:5px;max-height:240px;overflow:auto;font:12px monospace}label{cursor:pointer}a{color:#d9b969}.muted{color:#b1bfbc}@media(max-width:600px){main{padding:15px}section{padding:13px}header{display:block}}
</style><main><header><div><small>SUEZ / TREASURY</small><h1>Setup Center</h1><small>Local installation · Windows x64</small></div><button id="close">Close setup</button></header>
<p>Your computer is scanned locally. No hardware inventory is uploaded to Treasury. The wizard installs only selected components. MetaTrader must be installed and signed in through your broker. Real trading is disabled.</p>
<section><h2>1 · Computer scan</h2><div id="hardware" class="grid"></div><p id="inventory"></p><button id="scan">Scan again</button></section>
<section><h2>2 · Choose packages</h2><p><label><input type="checkbox" id="core" checked> Treasury Connect — Python 3.12 if needed, isolated MT5 and keyring libraries, market connector and desktop shortcut.</label></p><p><label><input type="checkbox" id="ai" checked> Research Agent — compatible OpenCode (125 MB if missing), Ollama (1.95 GB if missing), one chosen model and local research configuration.</label></p><p>OpenCode and Ollama are hash-verified official packages. Allow 8 GB on the runtime drive for a new Ollama install plus the model budget. Installer prompts may appear. No existing models are deleted.</p>
<div class="actions"><button id="install-core">Approve market connector</button><button id="install-runtime">Approve AI runtimes</button></div></section>
<section><h2>3 · Select a model</h2><p>Installed models have zero download. Other local models are experimental and require a synthetic compatibility test. Models unsuitable for current memory or disk are disabled. If Ollama is offline, start its runtime first and rescan.</p><div class="scroll"><table><thead><tr><th>Choose</th><th>Model</th><th>Installed / download</th><th>RAM</th><th>Recommendation</th></tr></thead><tbody id="models"></tbody></table></div><div class="actions"><button id="install-model">Approve selected model</button><button id="install-all" class="primary">Approve all selected steps</button></div></section>
<section><h2>4 · Installation progress</h2><p id="state" role="status">Waiting for scan</p><pre id="log"></pre><p>Keep this window open during installation. If a step fails, later steps are not run. No percentage is invented; the actual installer output is shown.</p></section>
<section><h2>5 · Start and connect</h2><p>Launch the installed packages after setup. Pairing and local approval of AI questions still take place in the dedicated terminal. The AI agent must pass its synthetic test before receiving personal data. Existing MT5 pairing is reused. The setup window can be closed once these separate processes are running.</p><div class="actions"><button id="launch-core">Launch Treasury Connect</button><button id="launch-agent">Launch selected Research Agent</button><a class="action" href="https://treasury.suezcanal.xyz/treasury-guide.html" target="_blank" rel="noopener noreferrer">Pairing guide</a><a class="action" href="https://treasury.suezcanal.xyz/api/workspace?support_page=1" target="_blank" rel="noopener noreferrer">Report a problem</a></div></section>
</main><script nonce="NONCE">
const token=location.hash.slice(1)||sessionStorage.getItem('treasury-setup-token')||'';if(location.hash)sessionStorage.setItem('treasury-setup-token',token);history.replaceState(null,'',location.pathname);const $=id=>document.getElementById(id);let scan=null,selected='',busy=false,signature='';function node(tag,txt){const e=document.createElement(tag);e.textContent=txt;return e}async function api(path,body){const r=await fetch(path,{cache:'no-store',headers:{'X-Treasury-Token':token,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});const j=await r.json();if(!r.ok)throw Error(j.error||'Local setup unavailable');return j}
function render(s){scan=s.scan;busy=s.busy;$('state').textContent=s.status;$('log').textContent=s.log||'';for(const id of ['scan','install-core','install-runtime','install-model','install-all','launch-core','launch-agent','close'])$(id).disabled=busy;const sig=JSON.stringify(scan);if(scan&&sig!==signature){signature=sig;$('hardware').replaceChildren();for(const [k,v] of [['RAM',scan.ram+' GB'],['Free RAM',scan.freeRam+' GB'],['Model disk',scan.disk+' GB'],['Runtime disk',scan.systemDisk+' GB']]){const d=node('div','');d.className='metric';d.append(node('small',k),node('strong',v));$('hardware').append(d)}$('inventory').textContent='CPU: '+scan.cpu.join(', ')+' | GPU: '+scan.gpu.join(', ')+' | Python launcher: '+(scan.pythonLauncher?'detected':'not detected')+' | WinGet: '+(scan.winget?'detected':'not detected')+' · MT5: '+(scan.mt5Running?'running':'not running')+' · Core: '+(scan.coreReady?'detected':'not installed')+' · OpenCode: '+(scan.openCode||'missing / incompatible')+' · Ollama: '+(scan.ollamaOnline?'online':scan.ollama?'installed, offline':'missing');if(!scan.models.some(m=>m.name===selected&&m.eligible))selected=scan.recommended||'';$('models').replaceChildren();for(const m of scan.models){const r=document.createElement('tr'),c=document.createElement('td'),i=document.createElement('input');i.type='radio';i.name='model';i.value=m.name;i.disabled=!m.eligible;i.checked=m.name===selected;i.onchange=()=>{selected=m.name;controls()};c.append(i);r.append(c,node('td',m.name),node('td',m.installed?'Installed · '+m.size+' GB':'Download '+m.download+' GB'),node('td',m.minRam+' GB'),node('td',!m.eligible?'Unavailable':m.name===scan.recommended?'Recommended':m.experimental?'Existing · experimental':'Compatible'));$('models').append(r)}}controls()}
function controls(){if(!scan)return;$('install-model').disabled=busy||!selected||!scan.openCode||!scan.ollamaOnline;$('launch-core').disabled=busy||!scan.coreReady;$('launch-agent').disabled=busy||!scan.openCode||!scan.ollamaOnline||!scan.models.some(m=>m.name===selected&&m.installed&&m.eligible);$('install-all').disabled=busy||(!$('core').checked&&!$('ai').checked)||($('ai').checked&&!selected);}
async function refresh(){try{render(await api('/state'))}catch(e){$('state').textContent=e.message}}async function act(action,extra={}){try{render(await api('/action',{action,...extra}))}catch(e){$('state').textContent=e.message}}
$('scan').onclick=()=>act('scan');$('core').onchange=controls;$('ai').onchange=controls;$('install-core').onclick=()=>{if(confirm('Install or update Treasury Connect and its dependencies? Close any older Treasury Connect first.'))act('install',{steps:['core']})};$('install-runtime').onclick=()=>{if(confirm('Install missing OpenCode and Ollama and start local Ollama?'))act('install',{steps:['runtime']})};$('install-model').onclick=()=>{if(confirm('Use or download '+selected+'?'))act('install',{steps:['model'],model:selected})};$('install-all').onclick=()=>{const steps=[];if($('core').checked)steps.push('core');if($('ai').checked)steps.push('runtime','model');if(confirm('Approve selected steps: '+steps.join(', ')+(steps.includes('model')?' · '+selected:'')+'? No pairing or private analysis is authorized.'))act('install',{steps,model:selected})};$('launch-core').onclick=()=>act('launch_core');$('launch-agent').onclick=()=>act('launch_agent',{model:selected});$('close').onclick=async()=>{try{await api('/action',{action:'close'});$('state').textContent='Setup closed';sessionStorage.removeItem('treasury-setup-token');clearInterval(timer)}catch(e){$('state').textContent=e.message}};refresh();const timer=setInterval(refresh,1500);
</script></html>
'@
$nonce=New-Secret;$html=$html.Replace('NONCE',$nonce)
$script:scan=$null;$script:proc=$null;$script:queue=@();$script:model=$null;$script:status='Ready';$script:log='';$script:done=$false;$script:step=''
function Get-State {
 if($script:proc){
  if(Test-Path -LiteralPath $script:stdout){$script:log=(Get-Content -LiteralPath $script:stdout -Tail 35 -ErrorAction SilentlyContinue|Out-String)}
  if(Test-Path -LiteralPath $script:stderr){$script:log+=(Get-Content -LiteralPath $script:stderr -Tail 10 -ErrorAction SilentlyContinue|Out-String)}
  if($script:log.Length -gt 12000){$script:log=$script:log.Substring($script:log.Length-12000)}
  if($script:proc.HasExited){
   $code=$script:proc.ExitCode;$script:proc=$null
   if($code -ne 0){$script:queue=@();$script:status="Failed: $($script:step) (exit $code)"}
   else{
    try{$script:scan=Scan;$script:status="Completed: $($script:step)";if($script:queue.Count){Start-Next}}catch{$script:queue=@();$script:status='Verification failed: '+$_.Exception.Message}
   }
  }
 }
 return @{scan=$script:scan;busy=[bool]$script:proc;status=$script:status;log=$script:log}
}
function Assert-Choice($model){
 if(-not (Valid-Model $model) -or -not @($script:scan.models|Where-Object {$_.name -ceq $model -and $_.eligible}).Count){throw 'Select a compatible detected model'}
}
function Start-Next {
 if(-not $script:queue.Count){return}
 $step=$script:queue[0];$script:queue=@($script:queue|Select-Object -Skip 1)
 $script:step=$step
 if($step -eq 'core'){$path=Get-Package core;$flags='-InstallOnly'}
 elseif($step -eq 'runtime'){$path=Get-Package agent;$flags='-Wizard -RuntimeOnly -ApprovedRuntimes -ApprovedStart'}
 elseif($step -eq 'model'){Assert-Choice $script:model;if(-not $script:scan.openCode -or -not $script:scan.ollamaOnline){throw 'Approve runtimes before model setup'};$path=Get-Package agent;$flags='-Wizard -InstallOnly -ApprovedModel -Model "'+$script:model+'"'}
 else{throw 'Unknown step'}
 $script:stdout=Join-Path $root 'install.stdout.log';$script:stderr=Join-Path $root 'install.stderr.log'
 $script:log='';$script:status="Installing: $step"
 $script:proc=Start-Process -FilePath "$PSHOME\powershell.exe" -ArgumentList "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$path`" $flags" -RedirectStandardOutput $script:stdout -RedirectStandardError $script:stderr -WindowStyle Hidden -PassThru
}
function Send-Response($ctx,$code,$body,$mime){
 $r=$ctx.Response;$r.StatusCode=$code;$r.ContentType=$mime;$r.Headers['Cache-Control']='no-store';$r.Headers['X-Content-Type-Options']='nosniff';$r.Headers['X-Frame-Options']='DENY';$r.Headers['Referrer-Policy']='no-referrer';$r.Headers['Content-Security-Policy']="default-src 'none'; script-src 'nonce-$nonce'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
 $bytes=[Text.Encoding]::UTF8.GetBytes($body);$r.ContentLength64=$bytes.Length;try{$r.OutputStream.Write($bytes,0,$bytes.Length)}finally{$r.Close()}
}
function Reply($ctx,$code,$value){Send-Response $ctx $code ($value|ConvertTo-Json -Depth 10 -Compress) 'application/json; charset=utf-8'}
try{
 $script:scan=Scan
 Write-Host "Treasury Setup Center: open your local browser. Close this terminal only after installation ends."
 Start-Process "$origin/#$token"
 $pending=$listener.BeginGetContext($null,$null);$idle=[DateTime]::UtcNow
 while(-not $script:done){
  if(-not $pending.AsyncWaitHandle.WaitOne(1000)){
   $null=Get-State
   if(-not $script:proc -and ([DateTime]::UtcNow-$idle).TotalMinutes -gt 30){break}
   continue
  }
  $ctx=$listener.EndGetContext($pending);$pending=$listener.BeginGetContext($null,$null)
  try{
   $r=$ctx.Request
   if($r.UserHostName -ne "127.0.0.1:$port" -or -not [Net.IPAddress]::IsLoopback($r.RemoteEndPoint.Address)){Reply $ctx 403 @{error='Invalid host'};continue}
   if($r.HttpMethod -eq 'GET' -and $r.Url.AbsolutePath -eq '/'){Send-Response $ctx 200 $html 'text/html; charset=utf-8';continue}
   if($r.Headers['X-Treasury-Token'] -cne $token){Reply $ctx 403 @{error='Invalid setup session'};continue}
   $idle=[DateTime]::UtcNow
   if($r.HttpMethod -eq 'GET' -and $r.Url.AbsolutePath -eq '/state'){Reply $ctx 200 (Get-State);continue}
   if($r.HttpMethod -ne 'POST' -or $r.Url.AbsolutePath -ne '/action' -or $r.Headers['Origin'] -cne $origin -or $r.ContentType -ne 'application/json' -or $r.ContentLength64 -lt 2 -or $r.ContentLength64 -gt 4096){Reply $ctx 403 @{error='Invalid local request'};continue}
   $reader=New-Object IO.StreamReader($r.InputStream,[Text.Encoding]::UTF8);try{$b=$reader.ReadToEnd()|ConvertFrom-Json}finally{$reader.Dispose()}
   $null=Get-State
   if($script:proc){Reply $ctx 409 @{error='Installation running'};continue}
   switch -CaseSensitive ($b.action){
    'scan'{$script:scan=Scan;$script:status='Scan complete'}
    'install'{
     $steps=@($b.steps)
     if(-not $steps.Count -or $steps.Count -gt 3 -or @($steps|Where-Object {$_ -cnotin @('core','runtime','model')}).Count -or @($steps|Select-Object -Unique).Count -ne $steps.Count){throw 'Invalid installation plan'}
     $script:scan=Scan
     if($steps -contains 'model'){Assert-Choice $b.model}
     $script:model=$b.model;$script:queue=@(@('core','runtime','model')|Where-Object {$steps -contains $_});Start-Next
    }
    'launch_core'{
     $py=Join-Path $env:LOCALAPPDATA 'Suez\TreasuryConnect\venv\Scripts\python.exe';$file=Join-Path $env:LOCALAPPDATA 'Suez\TreasuryConnect\mt5_start.py'
     if(-not (Test-Path -LiteralPath $py) -or -not (Test-Path -LiteralPath $file)){throw 'Install Treasury Connect first'}
     Start-Process -FilePath $py -ArgumentList ('-u "'+$file+'"');$script:status='Market connector launched. Check its terminal for pairing and feed status.'
    }
    'launch_agent'{
     $script:scan=Scan;Assert-Choice $b.model
     if(-not @($script:scan.models|Where-Object {$_.name -ceq $b.model -and $_.installed}).Count -or -not $script:scan.openCode -or -not $script:scan.ollamaOnline){throw 'Install model and runtimes first'}
     $path=Get-Package agent;Start-Process -FilePath "$PSHOME\powershell.exe" -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "'+$path+'" -Connect -Model "'+$b.model+'"')
     $script:status='Research terminal launched. Complete the synthetic test and pairing.'
    }
    'close'{$script:done=$true;$script:status='Setup closed'}
    default{throw 'Unknown action'}
   }
   Reply $ctx 200 (Get-State)
  }catch{$script:queue=@();$script:status=$_.Exception.Message;try{Reply $ctx 400 @{error=$script:status}}catch{}}
 }
}finally{$listener.Close()}
