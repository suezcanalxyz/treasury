# Treasury Setup Center v0.7.7. Windows x64, current user, local browser only.
param([switch]$SelfTest,[switch]$LauncherManaged,[switch]$Reconnect,[switch]$ApprovedReconnect,[switch]$MarketOnly)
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
function Find-MT5 {
 $running=@(Get-Process terminal64 -ErrorAction SilentlyContinue)
 if($running.Count){return @{detected=$true;running=$true}}
 $paths=@()
 foreach($baseDir in @($env:ProgramFiles,${env:ProgramFiles(x86)},$env:LOCALAPPDATA)){
  if($baseDir -and (Test-Path -LiteralPath $baseDir)){foreach($dir in @(Get-ChildItem -LiteralPath $baseDir -Directory -ErrorAction SilentlyContinue|Where-Object {$_.Name -match 'MetaTrader|MT5'})){$paths+=Join-Path $dir.FullName 'terminal64.exe'}}
 }
 foreach($key in @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*')){
  foreach($app in @(Get-ItemProperty -Path $key -ErrorAction SilentlyContinue|Where-Object {$_.DisplayName -match 'MetaTrader 5|MT5'})){if($app.InstallLocation){$paths+=Join-Path $app.InstallLocation 'terminal64.exe'}}
 }
 $found=@($paths|Where-Object {Test-Path -LiteralPath $_ -PathType Leaf}|Sort-Object -Unique)
 return @{detected=($found.Count -gt 0);running=$false;paths=$found}
}
function Start-TrackedChild($arguments,$stdout,$stderr){
 $p=Start-Process -FilePath "$PSHOME\powershell.exe" -ArgumentList $arguments -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -PassThru
 # Windows PowerShell may lose the exit code if the process handle is never opened.
 $null=$p.Handle
 return $p
}
function Read-ChildExit($p){
 $p.WaitForExit()
 $p.Refresh()
 $code=$p.ExitCode
 if($null -eq $code){throw 'Installer exit status unavailable'}
 return [int]$code
}
function Test-StepEvidence($step,$scan,$model){
 switch -CaseSensitive ($step){
  'core'{return [bool]$scan.coreReady}
  'runtime'{return [bool]($scan.openCode -and $scan.ollamaOnline)}
  'model'{return [bool](@($scan.models|Where-Object {$_.name -ceq $model -and $_.installed}).Count -gt 0)}
  default{return $false}
 }
}
function Find-Python {
 $p=Get-Command py.exe -ErrorAction SilentlyContinue
 if($p){try{& $p.Source -3.12 -c "import struct; assert struct.calcsize('P')==8" 2>$null;if($LASTEXITCODE -eq 0){return $true}}catch{}}
 $exe=Join-Path $env:LOCALAPPDATA 'Programs\Python\Python312\python.exe'
 if(Test-Path -LiteralPath $exe){try{& $exe -c "import struct; assert struct.calcsize('P')==8" 2>$null;if($LASTEXITCODE -eq 0){return $true}}catch{}}
 return $false
}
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
 # An offline Ollama service is not evidence that no models exist. Read manifest names only.
 $offlineModels=@()
 if(-not $online){
  $manifestRoot=Join-Path $modelDir 'manifests'
  if(Test-Path -LiteralPath $manifestRoot -PathType Container){
   foreach($manifest in @(Get-ChildItem -LiteralPath $manifestRoot -File -Recurse -ErrorAction SilentlyContinue|Select-Object -First 200)){
    $relative=$manifest.FullName.Substring($manifestRoot.Length).TrimStart('\','/')
    $parts=@($relative -split '[\\/]')
    if($parts.Count -eq 4 -and $parts[0] -eq 'registry.ollama.ai'){
     $name=if($parts[1] -eq 'library'){$parts[2]+':'+$parts[3]}else{$parts[1]+'/'+$parts[2]+':'+$parts[3]}
     if(Valid-Model $name){$offlineModels+=$name}
    }
   }
  }
 }
 $inventoryPending=[bool]($ollama -and -not $online)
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
 $coreReady=$false
 if((Test-Path -LiteralPath $py) -and (Test-Path -LiteralPath $launcher)){try{& $py -c "import MetaTrader5, keyring; from keyring.backends.Windows import WinVaultKeyring; from importlib.metadata import version; assert version('MetaTrader5')=='5.0.6231' and version('keyring')=='25.7.0'" 2>$null;$coreReady=$LASTEXITCODE -eq 0}catch{}}
 $coreDamaged=(-not $coreReady -and ((Test-Path -LiteralPath $py) -or (Test-Path -LiteralPath $launcher)))
 $mt5=Find-MT5;$python=Find-Python;$winget=[bool](Get-Command winget -ErrorAction SilentlyContinue)
 $windowsOK=([int]$os.BuildNumber -ge 10240)
 $coreCompatible=$windowsOK -and $ram -ge 4 -and $free -ge 1 -and ($coreReady -or ($sysdisk -ge 2 -and ($python -or $winget)))
 $runtimeReserve=if(-not $ollama){8}elseif(-not $version){2}else{0}
 $sameDrive=[IO.Path]::GetPathRoot([IO.Path]::GetFullPath($modelDir)) -eq [IO.Path]::GetPathRoot($root)
 foreach($m in $models){
  if(-not $m.installed -and $sameDrive -and $disk -lt ($runtimeReserve+2+$m.download)){$m.eligible=$false}
 }
 $recommended=@($models|Where-Object {$_.installed -and $_.eligible -and -not $_.experimental}|Sort-Object size|Select-Object -Last 1)
 if(-not $recommended.Count){$recommended=@($models|Where-Object {$_.installed -and $_.eligible}|Sort-Object size|Select-Object -Last 1)}
 if(-not $recommended.Count){$recommended=@($models|Where-Object {$_.eligible -and -not $_.experimental}|Sort-Object size|Select-Object -Last 1)}
 $coreReasons=@()
 if(-not $windowsOK){$coreReasons+='Windows 10/11 x64 required'}
 if($ram -lt 4){$coreReasons+='At least 4 GB total RAM required'}
 if($free -lt 1){$coreReasons+='Free at least 1 GB RAM'}
 if(-not $coreReady -and $sysdisk -lt 2){$coreReasons+='Free at least 2 GB system disk'}
 if(-not $coreReady -and -not $python -and -not $winget){$coreReasons+='Python 3.12 x64 or WinGet required'}
 $aiReasons=@($coreReasons)
 if($ram -lt 6){$aiReasons+='At least 6 GB total RAM required for AI'}
 if($free -lt 2){$aiReasons+='Free at least 2 GB RAM for AI'}
 if($sysdisk -lt ($runtimeReserve + $(if($coreReady){0}else{2}))){$aiReasons+='Insufficient system disk for selected runtimes'}
 if(-not @($models|Where-Object {$_.eligible}).Count){$aiReasons+='No model fits the available RAM and storage'}
 if($inventoryPending){$aiReasons+='Verify the existing local Ollama model inventory first'}
 $aiCompatible=$coreCompatible -and $aiReasons.Count -eq 0
 if(-not $recommended.Count){$recommended=@($models|Where-Object {$_.installed -and $_.eligible}|Sort-Object size|Select-Object -Last 1)}
 return @{ram=$ram;freeRam=$free;disk=$disk;systemDisk=$sysdisk;cpu=@(Get-CimInstance Win32_Processor|Select-Object -ExpandProperty Name);gpu=@(Get-CimInstance Win32_VideoController|Select-Object -ExpandProperty Name);mt5Running=$mt5.running;mt5Detected=$mt5.detected;coreReady=$coreReady;coreDamaged=$coreDamaged;pythonReady=$python;winget=$winget;coreCompatible=$coreCompatible;aiCompatible=$aiCompatible;coreReasons=$coreReasons;aiReasons=$aiReasons;windowsOK=$windowsOK;runtimeReserve=$runtimeReserve;openCode=$version;ollama=[bool]$ollama;ollamaOnline=$online;inventoryPending=$inventoryPending;offlineModels=@($offlineModels|Sort-Object -Unique);models=$models;recommended=if($recommended.Count){$recommended[0].name}else{$null}}
}
$packages=@{
 core=@{file='treasury-connect-v3.8.ps1';hash='257df337b0964a0bbbd156264f6fb8b2e1893ac7a0c623156873f5f2fb3d7844'}
 agent=@{file='treasury-research-agent-v0.6.ps1';hash='3336ddb164258106146ab8d5c6431306dc6a76829275e9167dd21a2cd893f499'}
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
function Open-SetupListener {
 $listener=$null
 $port=0
 for($i=0;$i -lt 12;$i++){
  $candidate=New-Object System.Net.HttpListener
  $candidate.IgnoreWriteExceptions=$true
  $port=Get-Random -Minimum 49152 -Maximum 65535
  $candidate.Prefixes.Add("http://127.0.0.1:$port/")
  try{$candidate.Start();$listener=$candidate;break}
  catch{$lastBindError=$_.Exception.GetBaseException();$candidate.Close()}
 }
 if(-not $listener){Write-SetupLog ('Loopback bind failed: '+$lastBindError.GetType().Name)
  throw 'Local Setup Center could not bind to a loopback port'}
 return @{listener=$listener;port=$port}
}
function Write-SetupLog($message) {
 try{Add-Content -LiteralPath (Join-Path $root 'setup-center.log') -Value ('{0:o} {1}' -f [DateTime]::UtcNow,$message)}catch{}
}
if($SelfTest){
 $listener=(Open-SetupListener).listener
 try{if(-not (Valid-Model 'qwen3:4b') -or (Valid-Model 'x;cmd:1') -or (Valid-Model 'nomic-embed-text:latest')){throw 'Model guard failed'};foreach($expected in @(0,7)){ $out=Join-Path $root ('test-'+[guid]::NewGuid().ToString('N')+'.out');$err=$out+'.err';$p=$null;try{$p=Start-TrackedChild ('-NoProfile -NonInteractive -Command "Start-Sleep -Milliseconds 250; exit '+$expected+'"') $out $err;if(-not $p.WaitForExit(15000)){throw 'Test child timeout'};if((Read-ChildExit $p) -ne $expected){throw 'Child exit code regression'}}finally{if($p){$p.Dispose()};Remove-Item -LiteralPath $out,$err -Force -ErrorAction SilentlyContinue}};if(-not (Test-StepEvidence 'core' @{coreReady=$true} '') -or (Test-StepEvidence 'core' @{coreReady=$false} '')){throw 'Core evidence guard regression'};Write-Host 'Loopback listener, model guard and child exit verification passed'}finally{$listener.Close()}
 return
}
$html=@'
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Treasury · Setup Center</title><style>
:root{color-scheme:dark;font:15px system-ui;background:#10171b;color:#e8efec}*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0}main{max-width:1030px;margin:auto;padding:28px 22px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #34464c;padding-bottom:20px}h1{font-size:29px;margin:4px 0}h2{font-size:21px;margin:0 0 10px}h3{font-size:17px;margin:0}small,.muted{color:#aabcb9}p{color:#c0cdca;line-height:1.55;margin:8px 0 14px}section{background:#172126;border:1px solid #35464b;border-radius:12px;padding:20px;margin-top:18px}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.metric{background:#10191d;padding:13px;border-radius:7px}.metric strong{display:block;margin-top:6px;font-size:21px}.cards{display:grid;grid-template-columns:1fr 1fr;gap:14px}.package{background:#111b20;border:1px solid #405259;border-radius:10px;padding:19px;display:flex;flex-direction:column;gap:10px}.package[data-selected=true]{border:2px solid #d9b969;padding:18px}.package[data-compatible=false]{opacity:.65}.package p{font-size:13px;margin:0}.package .tag{align-self:flex-start;font-size:12px;font-weight:650}.tag.ok{color:#81c8a8}.tag.no{color:#f1aa90}.package .pick{margin-top:auto;width:100%}.requirements{font-size:12px;color:#aabcb9;border-top:1px solid #34464c;padding-top:10px;line-height:1.55}.actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:14px}button,a.action{font:inherit;font-weight:650;padding:13px 16px;border:1px solid #52666a;border-radius:7px;background:#25353b;color:#e8efec;cursor:pointer;text-decoration:none;display:inline-block}button.primary,.package[data-selected=true] .pick{background:#d9b969;color:#142025;border-color:#d9b969}button:disabled{opacity:.4;cursor:not-allowed}button:focus-visible,a:focus-visible{outline:2px solid white;outline-offset:3px}.full{width:100%}.steps{display:flex;gap:12px;flex-wrap:wrap;padding:16px 0;color:#aabcb9;font-size:12px}.steps b{color:#d9b969}.notice{background:#111b20;border:1px solid #43555a;border-radius:8px;padding:14px}.notice strong{display:block;margin-bottom:6px}.list{display:grid;gap:0}.line{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:11px 0;border-bottom:1px solid #34464c}.line small{display:block;margin-top:4px;line-height:1.4}.line .status{font-size:12px;text-align:end;color:#d9b969}.line .status.ok{color:#81c8a8}table{width:100%;border-collapse:collapse}th,td{padding:11px 8px;text-align:start;border-bottom:1px solid #34464c}th{font-size:11px;color:#aabcb9}tr:has(input:checked){background:#2b342d}input{accent-color:#d9b969}.scroll{overflow:auto}pre{background:#111b20;padding:12px;border-radius:6px;white-space:pre-wrap;overflow:auto;max-height:230px;font:12px monospace}a{color:#d9b969}label{cursor:pointer}footer{margin-top:16px;color:#aabcb9;font-size:12px}@media(max-width:620px){main{padding:14px}section{padding:14px}.cards,.grid{grid-template-columns:1fr 1fr}.cards{grid-template-columns:1fr}header{display:block}.line{grid-template-columns:1fr}.line .status{text-align:start}}
/* AI-first layout */
main{max-width:920px;padding:24px 22px}header h1{font-size:25px}.steps{padding:14px 0 0}.steps .current{color:#d9b969;font-weight:650}.choice-heading h2{font-size:25px;letter-spacing:-.4px;margin:6px 0 8px}.choice-heading p{font-size:14px;margin:0 0 16px}.eyebrow{font-size:11px;font-weight:650;letter-spacing:.07em;color:#aabcb9}.scan-summary{display:flex;align-items:center;gap:8px;border:1px solid #35464b;background:#111b20;border-radius:8px;padding:10px 12px;margin-bottom:14px;flex-wrap:wrap}.scan-summary strong{font-size:12px;flex:1}.scan-dot{width:8px;height:8px;border-radius:50%;background:#d9b969}.scan-dot.ready{background:#81c8a8}.quiet{padding:7px 10px;font-size:11px;background:transparent}.package{padding:18px;gap:10px}.package[data-selected=true]{padding:17px}.package-top{display:flex;justify-content:space-between;align-items:center;gap:5px}.package-icon{display:grid;place-items:center;width:42px;height:42px;border:1px solid #405259;border-radius:9px;background:#25353b;color:#d9b969}.package .tag{align-self:center;padding:4px 7px;border:1px solid #405259;border-radius:5px}.package h3{font-size:20px;line-height:1.25;letter-spacing:-.2px}.feature-list{padding:0;margin:3px 0;list-style:none;font-size:13px;line-height:1.55;display:grid;gap:5px;color:#e8efec}.feature-list li:before{content:'✓';color:#81c8a8;margin-inline-end:8px}.package .requirements{margin-top:auto;min-height:64px}.compat-detail{min-height:35px;font-size:12px!important;color:#aabcb9!important}.package[data-compatible=false] .compat-detail{color:#f1aa90!important}.package[data-compatible=true] .pick{background:#d9b969;color:#142025;border-color:#d9b969}.package[data-compatible=true]#card-core .pick{background:#25353b;color:#e8efec;border-color:#52666a}.package[data-selected=true]#card-core .pick{background:#d9b969;color:#142025;border-color:#d9b969}.scan-details{margin-top:14px;border-top:1px solid #35464b;padding-top:12px;font-size:12px;color:#aabcb9}.scan-details summary{cursor:pointer;margin-bottom:10px}.safety-note{font-size:12px;margin:12px 0 0;color:#aabcb9}.package[data-compatible=false]{opacity:1;border-style:dashed}.package[data-compatible=false] .pick{background:#25353b;color:#aabcb9;opacity:.55}.scan-details .grid{margin-top:12px}
.scan-permission-card{border:1px solid #405259;border-radius:10px;background:#111b20;padding:18px;display:grid;gap:12px;margin:14px 0}.scan-permission-card h3{font-size:17px}.scan-privacy{border-top:1px solid #35464b;padding-top:12px;font-size:13px;line-height:1.55;color:#aabcb9}.consent-row{display:flex;align-items:flex-start;gap:10px;padding:12px 0;font-size:13px;line-height:1.5}.consent-row input{margin-top:3px;flex:none}.consent-row span{flex:1}#scan-feedback{font-size:12px;margin-bottom:0}#scan-section{max-width:680px;margin-inline:auto}#change-package{margin-bottom:12px}.steps span.current{color:#d9b969;font-weight:650}
.package-components{border-top:1px solid #34464c;padding-top:12px;display:grid;gap:8px;font-size:13px}.preview-list{display:grid;gap:6px}.preview-row{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;font-size:12px;line-height:1.4}.preview-row span:first-child{min-width:0;overflow-wrap:anywhere}.preview-state{font-size:11px;text-align:end;color:#d9b969;flex:none;max-width:55%}.preview-state.ok{color:#81c8a8}.model-inventory{border:1px solid #34464c;background:#172126;border-radius:7px;padding:10px;display:grid;gap:6px}.model-inventory strong{font-size:12px}.model-inventory p{font-size:11px!important;color:#aabcb9}.model-inventory .preview-row{font-size:11px}.model-inventory .preview-state{font-size:10px}.package .requirements{min-height:0}.package-top .tag{max-width:66%;text-align:end}.package[data-compatible=false] .tag.pending{color:#d9b969}
</style></head><body><main><header><div><small>SUEZ / TREASURY</small><h1>Setup Center</h1><small>Local installation · Windows x64 · v0.7.7</small></div><button id="close">Close</button></header>
<div class="steps" aria-label="Setup progress"><span id="step-scan" class="current">01 Scan</span><span>→</span><span id="step-choose">02 Choose</span><span>→</span><span id="step-review">03 Install</span><span>→</span><span id="step-finish">04 Connect</span></div>
<section id="workstation-status"><h2 id="workstation-path">Checking this PC…</h2><p id="workstation-mt5" role="status">Checking MetaTrader 5…</p><div id="launcher-update" class="muted" hidden><p id="launcher-update-message"></p><a href="https://treasury.suezcanal.xyz/treasury-guide.html#setup-center" target="_blank" rel="noopener noreferrer">Get launcher update</a></div></section>
<section id="reconnect-section" hidden><h2>Reconnect this PC</h2><p>Authorize Treasury to open MetaTrader 5, start the connector, and start local AI if configured. Treasury will reopen to show the updated connection and market data.</p><div class="actions"><button id="reconnect" class="primary">Authorize reconnect</button><button id="guided">Open guided setup</button></div><p id="reconnect-status" role="status"></p></section>
<section id="scan-section"><div class="choice-heading"><small class="eyebrow">BEFORE YOU START</small><h2>Check your computer</h2><p>Allow Treasury to check which version will work on this computer.</p></div>
<div class="scan-permission-card"><div class="package-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/></svg></div><h3>What we check</h3><ul class="feature-list"><li>Windows version, processor and GPU</li><li>Installed RAM, available memory and free disk space</li><li>MetaTrader, Python, OpenCode, Ollama and installed AI models</li></ul><div class="scan-privacy">The scan stays on your computer. No personal files, broker passwords or hardware inventory are uploaded. This step does not install software.</div></div>
<label class="consent-row"><input type="checkbox" id="scan-consent"> <span>I authorize this local compatibility scan.</span></label><button class="primary full" id="authorize-scan" disabled>Scan my computer</button><p id="scan-feedback" role="status" aria-live="polite">Waiting for your permission.</p></section>
<section id="choice-section" hidden><div class="choice-heading"><small class="eyebrow">YOUR WORKSTATION</small><h2>Do you want to use local AI?</h2><p>Choose one of the versions below. Compatibility is based on your computer scan.</p></div>
<div class="scan-summary"><span class="scan-dot" id="scan-dot"></span><strong id="scan-summary-text">Checking your computer…</strong><button id="scan" class="quiet">Scan again</button></div>
<div class="cards">
<article class="package" id="card-ai"><div class="package-top"><span class="package-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg></span><span class="tag" id="compat-ai">Checking…</span></div><small class="eyebrow">YES, WITH AI</small><h3>Treasury Connect + AI</h3><p>Full workstation with a private local model for research and strategy analysis.</p><ul class="feature-list"><li>Market data and wallet</li><li>Paper trading and strategies</li><li>Local AI assistant</li><li>Reuse existing compatible models</li></ul><div class="package-components"><strong>Included components</strong><div id="preview-ai" class="preview-list"></div><div id="existing-models" class="model-inventory"></div><button id="verify-inventory" class="quiet full" hidden>Start Ollama &amp; verify models</button></div><div class="requirements"><strong>Requirements</strong><br>Windows x64 · 6 GB RAM minimum · 2 GB free RAM · runtime and model storage · GPU optional.</div><p class="compat-detail" id="reason-ai" role="status"></p><button class="pick" id="pick-ai" disabled>Continue with AI</button></article>
<article class="package" id="card-core"><div class="package-top"><span class="package-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4m-6-8 4-4 3 2 4-4"/></svg></span><span class="tag" id="compat-core">Checking…</span></div><small class="eyebrow">NO, WITHOUT AI</small><h3>Treasury Connect</h3><p>Lightweight workstation for market data, wallet connection and paper trading.</p><ul class="feature-list"><li>Market data and wallet</li><li>Paper trading and strategies</li><li>No AI downloads</li><li>Add AI later if compatible</li></ul><div class="package-components"><strong>Included components</strong><div id="preview-core" class="preview-list"></div></div><div class="requirements"><strong>Requirements</strong><br>Windows x64 · 4 GB RAM · 1 GB free RAM · 2 GB disk for new connector · Python 3.12 or WinGet.</div><p class="compat-detail" id="reason-core" role="status"></p><button class="pick" id="pick-core" disabled>Continue without AI</button></article>
</div>
<details class="scan-details"><summary>Computer details &amp; compatibility</summary><div id="hardware" class="grid"></div><p id="inventory" class="muted"></p><p>Compatibility is a conservative estimate; actual AI speed depends on hardware and model. Hardware and software inventory stays on this computer.</p></details>
<p class="safety-note">Read-only broker access · No real orders · Local installation requires your approval.</p></section>
<section id="review" hidden><div class="choice-heading"><small class="eyebrow">SELECTED PACKAGE</small><h2>Review &amp; install</h2></div><p id="chosen"></p><button id="change-package" class="quiet">← Change version</button><div class="notice"><strong>MetaTrader 5 desktop</strong><p id="mt5-status"></p><div class="actions" id="mt5-download" hidden><a class="action" id="mt5-download-link" href="https://www.metatrader5.com/en/download" target="_blank" rel="noopener noreferrer">Download official MT5</a><button id="rescan">Check again</button></div><p class="muted">If your broker supplies its own MT5, use that installer instead. Open the desktop terminal and sign in. Treasury does not download broker credentials or overwrite existing MT5 installations.</p></div>
<div id="model-section" hidden><h3 style="margin-top:16px">Choose local model</h3><p>Reuse compatible existing models without downloading. If Ollama is installed but offline, start it from the control below to scan its model inventory. Unknown local models require a synthetic test.</p><button id="discover" hidden>Start local Ollama &amp; detect models</button><div class="scroll"><table><thead><tr><th>Choose</th><th>Model</th><th>Installed / download</th><th>RAM</th><th>Status</th></tr></thead><tbody id="models"></tbody></table></div></div>
<h3 style="margin-top:18px">Installation plan</h3><p>Only missing or incompatible components will be installed. Existing compatible components are retained.</p><div id="plan" class="list"></div><p id="block" role="status"></p><label id="install-consent-row" class="consent-row"><input type="checkbox" id="consent"> <span>I approve the listed installation and local service startup. No private AI analysis or broker orders are authorized.</span></label><div class="actions"><button class="primary full" id="install" disabled>Install selected package</button></div>
<div id="progress" hidden><h3 style="margin-top:18px">Installation status</h3><p id="state" role="status"></p><button id="retry-scan" class="quiet">Verify installed components again</button><details><summary>Technical details / installer log</summary><pre id="log"></pre></details></div></section>
<section id="finish-section" hidden><small class="eyebrow">READY TO CONNECT</small><h2>Finish setup</h2><p id="finish-info">The selected components have been verified. Open MetaTrader and sign in before finishing. Saved pairings are reused. Keep the service terminals open and check the connection in Treasury.</p><div id="finish-components" class="preview-list" style="margin-bottom:16px"></div><button class="primary full" id="finish" disabled>Connect</button><p id="finish-status" role="status"></p></section>
<footer><a href="https://treasury.suezcanal.xyz/api/workspace?support_page=1" target="_blank" rel="noopener noreferrer">Report a problem</a> · No hardware scan uploaded · Setup Center v0.7.7</footer>
</main><script nonce="NONCE">
const token=location.hash.slice(1)||sessionStorage.getItem('treasury-setup-token')||'';if(location.hash)sessionStorage.setItem('treasury-setup-token',token);history.replaceState(null,'',location.pathname);
const $=id=>document.getElementById(id);let reconnect=__RECONNECT_MODE__;
let installedLauncher='';
function returnToTreasury(){
 sessionStorage.removeItem('treasury-setup-token');
 location.replace('https://treasury.suezcanal.xyz/'+(installedLauncher?'?launcherVersion='+encodeURIComponent(installedLauncher):''));
}
$('reconnect-section').hidden=!reconnect;$('scan-section').hidden=reconnect;
api('/launcher-version').then(({installed,latest})=>{
 if(installed)installedLauncher=installed;
 if(!installed||!latest)return;
 const note=$('launcher-update');
 $('launcher-update-message').textContent='Launcher '+latest+' is available. You can reconnect with '+installed+'.';
 note.hidden=false;
}).catch(()=>{});
$('guided').onclick=()=>{reconnect=false;$('reconnect-section').hidden=true;controls()};
$('reconnect').onclick=async()=>{const b=$('reconnect');b.disabled=true;$('reconnect-status').textContent='Starting installed services…';try{await api('/action',{action:'reconnect',approved:true});returnToTreasury()}catch(e){$('reconnect-status').textContent=e.message;b.disabled=false}};let scan=null,mode='',selected='',busy=false,signature='',status='',inFlight=false,hadInstall=false,stage='scan';function node(tag,txt){const e=document.createElement(tag);e.textContent=txt;return e}
async function api(path,body){const r=await fetch(path,{cache:'no-store',headers:{'X-Treasury-Token':token,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});const j=await r.json();if(!r.ok)throw Error(j.error||'Local setup unavailable');return j}
function chosenModel(){return scan?.models.find(m=>m.name===selected&&m.eligible)}
function line(title,detail,value,ok){const r=node('div','');r.className='line';const c=node('div','');c.append(node('strong',title),node('small',detail));const s=node('span',value);s.className='status'+(ok?' ok':'');r.append(c,s);$('plan').append(r)}
function componentPreview(){
 const base=[['MetaTrader 5',scan.mt5Running?'Running':scan.mt5Detected?'Installed':'Download required',scan.mt5Detected],['Python 3.12 x64',scan.pythonReady||scan.coreReady?'Installed':'Install',scan.pythonReady||scan.coreReady],['Treasury Connect',scan.coreReady?'Verified · reuse':'Install / repair',scan.coreReady]];
 function preview(root,items){root.replaceChildren();for(const [name,value,ok] of items){const r=node('div','');r.className='preview-row';const v=node('span',value);v.className='preview-state'+(ok?' ok':'');r.append(node('span',name),v);root.append(r);}}
 const model=scan.models.find(m=>m.name===scan.recommended&&m.eligible);
 preview($('preview-core'),base);
 preview($('preview-ai'),[...base,['OpenCode',scan.openCode?'Installed':'Install',!!scan.openCode],['Ollama',scan.ollamaOnline?'Running':scan.ollama?'Installed · offline':'Install',scan.ollamaOnline],['Local AI model',scan.inventoryPending?'Check inventory':model?(model.installed?'Reuse '+model.name:'Download '+model.download+' GB'):'No compatible model',!!model?.installed&&!scan.inventoryPending]]);
 const root=$('existing-models');root.replaceChildren(node('strong','Existing AI models'));
 const installed=scan.models.filter(m=>m.installed);
 if(scan.inventoryPending){root.append(node('p','Ollama is offline. Stored model names are provisional until verified.'));if(scan.offlineModels?.length){const list=node('div','');preview(list,scan.offlineModels.map(n=>[n,'Detected',false]));root.append(list)}}
 else if(installed.length){const list=node('div','');preview(list,installed.map(m=>[m.name,m.eligible?'Compatible · reuse':'Not compatible',m.eligible]));root.append(list)}
 else if(scan.offlineModels?.length){root.append(node('p','Local model manifests found but Ollama is not installed. Verify after runtime installation.'));const list=node('div','');preview(list,scan.offlineModels.map(n=>[n,'Detected',false]));root.append(list)}
 else root.append(node('p','No installed Ollama models detected.'));
 $('verify-inventory').hidden=!scan.inventoryPending;$('verify-inventory').disabled=busy||inFlight;
}
function plan(){if(!scan||!mode)return;$('plan').replaceChildren();line('MetaTrader 5','Desktop terminal; broker credentials remain in MT5.',scan.mt5Running?'Running':scan.mt5Detected?'Detected · start MT5':'Download required',scan.mt5Detected);line('Python 3.12 x64','User-scoped Python runtime, reused when compatible.',scan.pythonReady?'Already installed':scan.coreReady?'Existing isolated runtime':'Install via WinGet',scan.pythonReady||scan.coreReady);line('Treasury Connect','Private Python environment, MetaTrader5 5.0.6231, keyring 25.7.0, read-only connector and desktop shortcut.',scan.coreReady?'Verified · reuse':'Install / repair',scan.coreReady);if(mode==='ai'){line('OpenCode','Local CLI; pinned compatible v2.2.6+ runtime.',scan.openCode?'Installed '+scan.openCode:'Install · ~125 MB',!!scan.openCode);line('Ollama','Local model server at 127.0.0.1. Official installer if missing.',scan.ollamaOnline?'Running':scan.ollama?'Installed · start':'Install · ~1.95 GB',scan.ollamaOnline);const m=chosenModel();line('AI model',m?.name||'Choose a compatible model',m?(m.installed?'Reuse · no download':'Download '+m.download+' GB'):'Selection required',!!m?.installed)}}
let coreRunning=false,activeAgentModel=null;
function controls(){const scanning=inFlight&&!scan;$('authorize-scan').disabled=scanning||!$('scan-consent').checked;$('scan-consent').disabled=scanning;$('authorize-scan').textContent=scanning?'Scanning…':'Scan my computer';$('close').disabled=busy||inFlight;if(!scan){$('scan-section').hidden=reconnect;$('choice-section').hidden=true;$('review').hidden=true;$('finish-section').hidden=true;return;}for(const type of ['core','ai']){const ok=!!scan[type+'Compatible'];$('card-'+type).dataset.compatible=ok;$('card-'+type).dataset.selected=mode===type;const pending=type==='ai'&&scan.inventoryPending;$('compat-'+type).textContent=pending?'Verify models':ok?'Compatible':'Not compatible';$('compat-'+type).className='tag '+(pending?'pending':ok?'ok':'no');$('pick-'+type).disabled=busy||inFlight||!ok;$('pick-'+type).textContent=mode===type?'Selected':pending?'Verify models first':!ok?'Not available':type==='core'?'Continue without AI':'Continue with AI';$('reason-'+type).textContent=ok?(type==='ai'?'Compatible model available. Performance depends on hardware.':'No AI runtime required.'):(scan[type+'Reasons']||[]).join(' · ')||'Requirements not met'}$('scan-summary-text').textContent='Computer checked · '+scan.ram+' GB RAM · '+scan.freeRam+' GB available · '+scan.systemDisk+' GB free disk';$('scan-dot').classList.add('ready');$('scan-section').hidden=true;$('choice-section').hidden=stage!=='choose';$('review').hidden=stage!=='review';for(const step of ['scan','choose','review','finish'])$('step-'+step).classList.toggle('current',stage===step);$('model-section').hidden=mode!=='ai';$('chosen').textContent=mode==='ai'?'Treasury Connect + AI':'Treasury Connect';$('mt5-status').textContent=scan.mt5Running?'Detected and running. Verify your broker login in MT5.':scan.mt5Detected?'Installed. Open MT5 and sign in.':'No MT5 desktop terminal detected. Download it or open your existing broker terminal, then check again.';$('mt5-download').hidden=scan.mt5Running;$('mt5-download-link').hidden=scan.mt5Detected;$('discover').hidden=!scan.ollama||scan.ollamaOnline;$('discover').disabled=busy||inFlight;const m=chosenModel(),compatible=!!mode&&scan[mode+'Compatible'],ready=!!(compatible&&scan.coreReady&&scan.mt5Detected&&(mode==='core'||scan.openCode&&scan.ollamaOnline&&m?.installed));let block=!compatible?'This version is not compatible with the current scan.':!scan.mt5Detected?'Install or open MetaTrader 5 first.':mode==='ai'&&!m?'Choose a compatible model.':ready?'All selected components verified. Continue to Finish setup.':!scan.mt5Running?'Open MetaTrader 5 and check again before connecting.':'';$('block').textContent=block;const needsInstall=!scan.coreReady||mode==='ai'&&(!scan.openCode||!scan.ollama||!m?.installed)&&!scan.inventoryPending;$('install-consent-row').hidden=!needsInstall;$('install').hidden=!needsInstall;$('install').disabled=busy||inFlight||!compatible||!scan.mt5Detected||mode==='ai'&&!m||!$('consent').checked||ready;$('install').textContent=busy?'Installing…':scan.coreDamaged?'Repair':scan.coreReady||scan.pythonReady||scan.openCode||scan.ollama?'Install missing components':'Install';if(stage==='review'&&ready&&!busy&&!inFlight)stage='finish';if(stage==='finish'&&!ready)stage='review';$('review').hidden=stage!=='review';$('finish-section').hidden=stage!=='finish';$('step-review').classList.toggle('current',stage==='review');$('step-finish').classList.toggle('current',stage==='finish');$('change-package').disabled=busy||inFlight;const operational=coreRunning&&(mode==='core'||activeAgentModel===selected);$('finish').textContent=operational?'Open Treasury':'Connect';$('finish').disabled=busy||inFlight||!ready;$('finish-components').replaceChildren(...(ready?[node('div','✓ MetaTrader 5 running'),node('div','✓ Treasury Connect verified'),...(mode==='ai'?[node('div','✓ Local model: '+m.name)]:[])]:[]));$('scan').disabled=busy||inFlight;$('rescan').disabled=busy||inFlight;$('retry-scan').disabled=busy||inFlight;$('close').disabled=busy||inFlight;componentPreview();plan()}
let detectedWorkstation=false;
function render(s){
 if(s.reconnectIssue&&reconnect&&!scan&&!inFlight)$('reconnect-status').textContent=s.reconnectIssue;
 if(!detectedWorkstation&&s.workstation){
  detectedWorkstation=true;
  const mt5=s.workstation.mt5;
  $('workstation-path').textContent=s.workstation.profile?'Reconnect this PC':'First-time setup';
  $('workstation-mt5').textContent=mt5.running?'MetaTrader 5 is running.':mt5.detected?'MetaTrader 5 is installed. Treasury can open it when you connect.':'MetaTrader 5 was not found on this PC.';
  if(reconnect&&!s.workstation.profile){reconnect=false;$('reconnect-section').hidden=true}
 }
 coreRunning=s.coreRunning;activeAgentModel=s.activeAgentModel;scan=s.scan;busy=s.busy;status=[s.status,s.marketNotice].filter(Boolean).join(' · ');const initial=stage==='scan';if(scan&&initial)stage='choose';if(scan&&s.installMode&&(busy||initial)){mode=s.installMode;selected=s.installModel||selected;stage='review';hadInstall=true;}$('state').textContent=status;$('log').textContent=s.log||'';$('progress').hidden=!hadInstall&&!busy;const sig=JSON.stringify(scan);if(scan&&sig!==signature){signature=sig;$('hardware').replaceChildren();for(const [k,v] of [['RAM',scan.ram+' GB'],['Free RAM',scan.freeRam+' GB'],['System disk',scan.systemDisk+' GB'],['Model disk',scan.disk+' GB']]){const d=node('div','');d.className='metric';d.append(node('small',k),node('strong',v));$('hardware').append(d)}$('inventory').textContent='CPU: '+scan.cpu.join(', ')+' · GPU: '+scan.gpu.join(', ')+' · Windows: '+(scan.windowsOK?'supported':'unsupported');if(!scan.models.some(m=>m.name===selected&&m.eligible))selected=scan.recommended||'';$('models').replaceChildren();for(const m of scan.models){const r=document.createElement('tr'),c=document.createElement('td'),i=document.createElement('input');i.type='radio';i.name='model';i.value=m.name;i.disabled=!m.eligible;i.checked=m.name===selected;i.onchange=()=>{selected=m.name;$('consent').checked=false;controls()};c.append(i);r.append(c,node('td',m.name),node('td',m.installed?'Installed · '+m.size+' GB':'Download '+m.download+' GB'),node('td',m.minRam+' GB'),node('td',!m.eligible?'Not compatible':m.name===scan.recommended?'Recommended':m.experimental?'Existing · test required':'Compatible'));$('models').append(r)}}controls()}
async function refresh(){if(inFlight)return;try{render(await api('/state'))}catch(e){if(!scan)$('scan-feedback').textContent=e.message;else{$('state').textContent=e.message;$('progress').hidden=false}}}
async function act(action,extra={}){if(inFlight)return;inFlight=true;controls();try{const s=await api('/action',{action,...extra});if(action==='finish'){returnToTreasury();return}render(s)}catch(e){if(action==='finish')$('finish-status').textContent=e.message;else if(!scan)$('scan-feedback').textContent=e.message;else{$('state').textContent=e.message;$('progress').hidden=false}}finally{inFlight=false;controls()}}
function choose(m){if(!scan||!scan[m+'Compatible']||busy||inFlight)return;mode=m;stage='review';$('consent').checked=false;controls();window.scrollTo({top:0,behavior:'smooth'})}
$('scan-consent').onchange=controls;$('authorize-scan').onclick=()=>{if(!$('scan-consent').checked)return;$('scan-feedback').textContent='Checking compatibility locally…';act('scan',{approved:true})};$('change-package').onclick=()=>{if(busy||inFlight)return;mode='';stage='choose';$('consent').checked=false;controls();window.scrollTo({top:0,behavior:'smooth'})};$('pick-core').onclick=()=>choose('core');$('pick-ai').onclick=()=>choose('ai');$('consent').onchange=controls;$('scan').onclick=$('rescan').onclick=$('retry-scan').onclick=()=>{$('consent').checked=false;act('scan',{approved:true})};$('verify-inventory').onclick=$('discover').onclick=()=>{if(confirm('Start the existing local Ollama service to verify installed models?')){act('discover',{approved:true})}};$('install').onclick=()=>{hadInstall=true;act('install_version',{mode,model:selected,approved:true})};$('finish').onclick=()=>{act('finish',{mode,model:selected})};$('close').onclick=async()=>{try{await api('/action',{action:'close'});sessionStorage.removeItem('treasury-setup-token');clearInterval(timer);document.body.textContent='Setup closed. You can close this tab.'}catch(e){$('state').textContent=e.message;$('progress').hidden=false}};refresh();const timer=setInterval(refresh,1500);
</script></body></html>
'@
$nonce=New-Secret;$html=$html.Replace('NONCE',$nonce).Replace('__RECONNECT_MODE__',$(if($Reconnect){'true'}else{'false'}))
$profilePath=Join-Path $root 'workstation.json'
function Get-WorkstationProfile {
 if(-not [IO.File]::Exists($profilePath)){return}
 try{
  $saved=[IO.File]::ReadAllText($profilePath)|ConvertFrom-Json
  if($saved.mode -ceq 'core' -or ($saved.mode -ceq 'ai' -and (Valid-Model $saved.model))){return $saved}
 }catch{}
}
$script:workstation=$null
function Save-Workstation($mode,$model){
 $temporary=Join-Path $root ([guid]::NewGuid().ToString('N')+'.tmp')
 try{
  [IO.File]::WriteAllText($temporary,(@{mode=$mode;model=$model}|ConvertTo-Json -Compress))
  if([IO.File]::Exists($profilePath)){[IO.File]::Replace($temporary,$profilePath,[NullString]::Value)}
  else{[IO.File]::Move($temporary,$profilePath)}
 }finally{[IO.File]::Delete($temporary)}
}
function Start-ExistingOllama {
 $o=Get-Command ollama -ErrorAction SilentlyContinue
 if(-not $o){$o=Get-Command (Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe')}
 $env:OLLAMA_HOST='127.0.0.1:11434'
 Start-Process -FilePath $o.Source -ArgumentList 'serve' -WindowStyle Hidden
 for($i=0;$i -lt 5;$i++){
  Start-Sleep -Seconds 1
  try{$null=Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2;return}catch{}
 }
 throw 'The installed Ollama service did not start. Open guided setup to check the local AI.'
}
function Open-MT5 {
 $terminal=Find-MT5
 if($terminal.running){return}
 if(-not $terminal.detected){throw 'MetaTrader 5 is missing. Open guided setup.'}
 if($terminal.paths.Count -ne 1){throw 'Multiple MetaTrader 5 installations found. Open your broker terminal, then retry.'}
 $exe=$terminal.paths[0]
 Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe)
 for($i=0;$i -lt 15;$i++){
  Start-Sleep -Seconds 1
  if((Find-MT5).running){return}
 }
 throw 'MetaTrader 5 did not start. Open your broker terminal and retry.'
}
function Test-MarketPairing($python){
 try{
  & $python -c "from keyring.backends.Windows import WinVaultKeyring; raise SystemExit(0 if WinVaultKeyring().get_password('Suez Treasury MT5','paired-device') else 1)" 2>$null
  return $LASTEXITCODE -eq 0
 }catch{return $false}
}
function Start-MarketConnector {
 if(-not $script:scan.coreReady){throw 'Treasury Connect needs attention. Open guided setup.'}
 if(-not $script:scan.mt5Running){Open-MT5}
 $py=Join-Path $env:LOCALAPPDATA 'Suez\TreasuryConnect\venv\Scripts\python.exe'
 if(-not (Test-CoreRunning)){
  # Check the local broker session without reading or transmitting login details.
  & $py -c "import MetaTrader5 as mt5; ready = mt5.initialize(timeout=10000) and mt5.account_info() is not None; mt5.shutdown(); raise SystemExit(0 if ready else 1)"
  if($LASTEXITCODE -ne 0){throw 'MetaTrader 5 is open. Sign in to your broker account, then retry.'}
 }
 if(-not (Test-CoreRunning)){
  $file=Join-Path $env:LOCALAPPDATA 'Suez\TreasuryConnect\mt5_start.py'
  if(Test-MarketPairing $py){
   $logs=Join-Path $root 'market'
   New-Item -ItemType Directory -Path $logs -Force|Out-Null
   Start-Process -FilePath $py -ArgumentList ('-u "'+$file+'"') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'connector.out.log') -RedirectStandardError (Join-Path $logs 'connector.err.log')
  }else{
   Start-Process -FilePath $py -ArgumentList ('-u "'+$file+'"')
  }
 }
 }
function Start-MarketDuringSetup {
 $script:marketNotice=''
 try{Start-MarketConnector}
 catch{$script:marketNotice=$_.Exception.Message}
}
function Connect-Workstation($mode,$model,[switch]$ReuseProfile){
 if($mode -cnotin @('core','ai')){throw 'Select a package in guided setup first'}
 $script:scan=Scan
 Start-MarketConnector
 try{
 $agentPath=$null
 if($mode -eq 'ai'){
  $python=Join-Path $env:LOCALAPPDATA 'Suez\TreasuryConnect\venv\Scripts\python.exe'
  if(-not (Test-MarketPairing $python)){throw 'Finish wallet pairing in Treasury Connect first. Then reconnect to start local AI.'}
  if($ReuseProfile -and $script:scan.ollama -and -not $script:scan.ollamaOnline){
   Start-ExistingOllama
   $script:scan=Scan
  }
  if(-not $script:scan.aiCompatible -or -not $script:scan.openCode -or -not $script:scan.ollamaOnline -or -not @($script:scan.models|Where-Object {$_.name -ceq $model -and $_.installed -and $_.eligible}).Count){throw 'Local AI needs attention. Open guided setup.'}
  if(-not (Valid-Model $model)){throw 'Choose a local model in guided setup.'}
  $active=Get-ActiveAgentModel
  if($active -and $active -cne $model){throw 'Close the current Research Agent terminal before switching models.'}
  if(-not $active){$agentPath=Get-Package agent}
 }
 if($agentPath){Start-Process -FilePath "$PSHOME\powershell.exe" -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "'+$agentPath+'" -Connect -Model "'+$model+'"')}
 }catch{
  if(-not $ReuseProfile){throw}
  Write-Warning ('Market connector started. Local AI needs attention: '+$_.Exception.Message)
 }
 if(-not $ReuseProfile){Save-Workstation $mode $model}
 $script:done=$true
}
function Test-CoreRunning {
 try{$handle=[Threading.Mutex]::OpenExisting('Local\SuezTreasuryConnect');$handle.Dispose();return $true}
 catch [Threading.WaitHandleCannotBeOpenedException]{return $false}
}
function Get-ActiveAgentModel {
 $dir=Join-Path $env:LOCALAPPDATA 'TreasuryResearchAgent'
 $lock=Join-Path $dir 'research-agent.lock'
 if(-not [IO.File]::Exists($lock)){return}
 try{$handle=[IO.File]::Open($lock,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite);$handle.Dispose();return}
 catch [IO.IOException]{}
 $heartbeat=Join-Path $dir 'research-agent.heartbeat'
 try{
  if(([DateTime]::UtcNow-[IO.File]::GetLastWriteTimeUtc($heartbeat)).TotalSeconds -lt 35){
   $value=[IO.File]::ReadAllText($heartbeat)
   if(Valid-Model $value){return $value}
  }
 }catch [IO.IOException]{}
}
$script:scan=$null;$script:scanAuthorized=$false;$script:installMode=$null;$script:proc=$null;$script:queue=@();$script:model=$null;$script:status='Ready';$script:reconnectIssue='';$script:marketNotice='';$script:log='';$script:done=$false;$script:step=''
function Get-State {
 if($script:proc){
  if(Test-Path -LiteralPath $script:stdout){$script:log=(Get-Content -LiteralPath $script:stdout -Tail 35 -ErrorAction SilentlyContinue|Out-String)}
  if(Test-Path -LiteralPath $script:stderr){$script:log+=(Get-Content -LiteralPath $script:stderr -Tail 10 -ErrorAction SilentlyContinue|Out-String)}
  if($script:log.Length -gt 12000){$script:log=$script:log.Substring($script:log.Length-12000)}
  if($script:proc.HasExited){
   $child=$script:proc;$script:proc=$null
   try{
    $code=Read-ChildExit $child
    $script:scan=Scan
    if($code -ne 0){$script:queue=@();$script:status="Failed: $($script:step) (exit $code)"}
    elseif(-not (Test-StepEvidence $script:step $script:scan $script:model)){$script:queue=@();$script:status="Verification failed: $($script:step) · installed components could not be confirmed. Scan again."}
    else{$script:status="Completed: $($script:step) · verified";if($script:step -eq 'core'){Start-MarketDuringSetup};if($script:queue.Count){Start-Next}}
   }catch{$script:queue=@();$script:status='Verification failed: '+$_.Exception.Message+' · scan again before retrying';try{$script:scan=Scan}catch{}}
   finally{$child.Dispose()}
  }
 }
 return @{workstation=$script:workstation;scan=$script:scan;busy=[bool]$script:proc;status=$script:status;reconnectIssue=$script:reconnectIssue;marketNotice=$script:marketNotice;log=$script:log;installMode=$script:installMode;installModel=$script:model;coreRunning=if($script:scanAuthorized){Test-CoreRunning}else{$false};activeAgentModel=if($script:scanAuthorized){Get-ActiveAgentModel}else{$null}}
}
function Assert-Choice($model){
 if(-not (Valid-Model $model) -or -not @($script:scan.models|Where-Object {$_.name -ceq $model -and $_.eligible}).Count){throw 'Select a compatible detected model'}
}
function Start-Next {
 if(-not $script:queue.Count){return}
 $step=$script:queue[0];$script:queue=@($script:queue|Select-Object -Skip 1)
 $script:step=$step
 if($step -eq 'core'){if(-not $script:scan.coreCompatible){throw 'Core requirements no longer met'};if($script:scan.coreReady){Start-MarketDuringSetup;Start-Next;return};$path=Get-Package core;$flags='-InstallOnly'}
 elseif($step -eq 'runtime'){if($script:scan.openCode -and $script:scan.ollamaOnline){Start-Next;return};$path=Get-Package agent;$flags='-Wizard -RuntimeOnly -ApprovedRuntimes -ApprovedStart'}
 elseif($step -eq 'model'){Assert-Choice $script:model;if(-not $script:scan.openCode -or -not $script:scan.ollamaOnline){throw 'Approve runtimes before model setup'};if(Test-StepEvidence 'model' $script:scan $script:model){$script:status='Existing model verified · no download';Start-Next;return};$path=Get-Package agent;$flags='-Wizard -InstallOnly -ApprovedModel -Model "'+$script:model+'"'}
 else{throw 'Unknown step'}
 $script:stdout=Join-Path $root 'install.stdout.log';$script:stderr=Join-Path $root 'install.stderr.log'
 $script:log='';$script:status="Installing: $step"
 $script:proc=Start-TrackedChild ("-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$path`" $flags") $script:stdout $script:stderr
}
function Send-Response($ctx,$code,$body,$mime){
 $r=$ctx.Response;$r.StatusCode=$code;$r.ContentType=$mime;$r.Headers['Cache-Control']='no-store';$r.Headers['X-Content-Type-Options']='nosniff';$r.Headers['X-Frame-Options']='DENY';$r.Headers['Referrer-Policy']='no-referrer';$r.Headers['Content-Security-Policy']="default-src 'none'; script-src 'nonce-$nonce'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
 $bytes=[Text.Encoding]::UTF8.GetBytes($body);$r.ContentLength64=$bytes.Length;try{$r.OutputStream.Write($bytes,0,$bytes.Length)}finally{$r.Close()}
}
function Reply($ctx,$code,$value){Send-Response $ctx $code ($value|ConvertTo-Json -Depth 10 -Compress) 'application/json; charset=utf-8'}
function Open-SetupBrowser {
 try{Start-Process "$origin/#$token" -ErrorAction Stop}
 catch{
  Write-SetupLog ("Browser launch failed: "+$_.Exception.GetType().Name)
  Add-Type -AssemblyName System.Windows.Forms
  $result=[Windows.Forms.MessageBox]::Show(
   "The default browser could not open. Copy the private setup link to open it in your browser on this PC?",
   'Treasury Setup Center','YesNo','Warning')
  if($result -ne 'Yes'){throw 'Local browser launch failed'}
  [Windows.Forms.Clipboard]::SetText("$origin/#$token")
 }
}
$listener=$null
$reopen=$null
try{
 if($LauncherManaged){$reopen=[Threading.EventWaitHandle]::OpenExisting('Local\SuezTreasurySetupReopenV3')}
 if($LauncherManaged -and $Reconnect -and $ApprovedReconnect -and -not $SelfTest){
  $saved=Get-WorkstationProfile
  if($saved){
   try{
    Connect-Workstation $(if($MarketOnly){'core'}else{$saved.mode}) $saved.model -ReuseProfile
    $launcherPath=Join-Path $env:LOCALAPPDATA 'Suez\TreasuryLauncher\TreasuryLauncher.exe'
    $installedVersion=[Reflection.AssemblyName]::GetAssemblyName($launcherPath).Version.ToString(3)
    Start-Process "$base/?launcherVersion=$installedVersion"
    return
   }catch{
    $script:reconnectIssue=$_.Exception.Message
    Write-SetupLog ("Saved reconnect failed: "+$script:reconnectIssue)
    $script:scan=$null
    $script:done=$false
   }
  }
 }
 # No full compatibility scan in guided setup until the user explicitly approves it.
 $loopback=Open-SetupListener
 $listener=$loopback.listener
 $port=$loopback.port
 $origin="http://127.0.0.1:$port"
 $pending=$listener.BeginGetContext($null,$null);$idle=[DateTime]::UtcNow
 Write-SetupLog "Local Setup Center listening on port $port"
 Open-SetupBrowser
 while(-not $script:done){
  if($reopen -and $reopen.WaitOne(0)){
   try{Open-SetupBrowser;$idle=[DateTime]::UtcNow}catch{Write-Warning 'Could not reopen the local browser'}
  }
  if(-not $pending.AsyncWaitHandle.WaitOne(1000)){
   $null=Get-State
   if(-not $script:proc -and ([DateTime]::UtcNow-$idle).TotalMinutes -gt 5){break}
   continue
  }
  $ctx=$listener.EndGetContext($pending);$pending=$listener.BeginGetContext($null,$null)
  try{
   $r=$ctx.Request
   if($r.UserHostName -ne "127.0.0.1:$port" -or -not [Net.IPAddress]::IsLoopback($r.RemoteEndPoint.Address)){Reply $ctx 403 @{error='Invalid host'};continue}
   if($r.HttpMethod -eq 'GET' -and $r.Url.AbsolutePath -eq '/'){Send-Response $ctx 200 $html 'text/html; charset=utf-8';continue}
   if($r.Headers['X-Treasury-Token'] -cne $token){Reply $ctx 403 @{error='Invalid setup session'};continue}
   $idle=[DateTime]::UtcNow
   if($r.HttpMethod -eq 'GET' -and $r.Url.AbsolutePath -eq '/launcher-version'){
    $versions=@{}
    try{
     $exe=Join-Path $env:LOCALAPPDATA 'Suez\TreasuryLauncher\TreasuryLauncher.exe'
     $installed=[Reflection.AssemblyName]::GetAssemblyName($exe).Version
     $versions.installed=$installed.ToString(3)
     $release=Invoke-RestMethod -Uri "$base/treasury-launcher-version.json" -TimeoutSec 3 -MaximumRedirection 0
     if($release.version -match '^\d{1,3}\.\d{1,3}\.\d{1,3}$'){
      $latest=[version]($release.version+'.0')
      if($latest -gt $installed){$versions=@{installed=$installed.ToString(3);latest=$latest.ToString(3)}}
     }
    }catch{}
    Reply $ctx 200 $versions;continue
   }
   if($r.HttpMethod -eq 'GET' -and $r.Url.AbsolutePath -eq '/state'){
    if(-not $script:workstation){
     $mt5=Find-MT5
     $script:workstation=@{profile=[bool](Get-WorkstationProfile);mt5=@{detected=$mt5.detected;running=$mt5.running}}
    }
    Reply $ctx 200 (Get-State);continue
   }
   if($r.HttpMethod -ne 'POST' -or $r.Url.AbsolutePath -ne '/action' -or $r.Headers['Origin'] -cne $origin -or $r.ContentType -ne 'application/json' -or $r.ContentLength64 -lt 2 -or $r.ContentLength64 -gt 4096){Reply $ctx 403 @{error='Invalid local request'};continue}
   $reader=New-Object IO.StreamReader($r.InputStream,[Text.Encoding]::UTF8);try{$b=$reader.ReadToEnd()|ConvertFrom-Json}finally{$reader.Dispose()}
   $null=Get-State
   if($script:proc){Reply $ctx 409 @{error='Installation running'};continue}
   switch -CaseSensitive ($b.action){
    'scan'{if($b.approved -isnot [bool] -or -not $b.approved){throw 'Explicit scan permission required'};$script:scanAuthorized=$true;$script:scan=Scan;$script:status='Scan complete'}
    'install_version'{
     if(-not $script:scanAuthorized -or -not $script:scan){throw 'Authorize and complete the computer scan first'}
     if($b.approved -isnot [bool] -or -not $b.approved -or $b.mode -cnotin @('core','ai')){throw 'Choose and approve one package'}
     $script:scan=Scan
     if(-not $script:scan.mt5Detected -or -not $script:scan.coreCompatible){throw 'Core requirements or MetaTrader missing'}
     if($b.mode -eq 'ai'){if(-not $script:scan.aiCompatible){throw 'AI requirements not met'};Assert-Choice $b.model}
     $script:installMode=$b.mode;$script:model=$b.model;$script:queue=if($b.mode -eq 'ai'){@('core','runtime','model')}else{@('core')};$script:queue=@($script:queue);$script:status='Installation plan approved';Start-Next
    }
    'discover'{
     if($b.approved -isnot [bool] -or -not $b.approved){throw 'Explicit permission required to start Ollama'}
     if(-not $script:scanAuthorized -or -not $script:scan){throw 'Authorize and complete the computer scan first'}
     $script:scan=Scan;if(-not $script:scan.ollama){throw 'Install Ollama first'}
     if(-not $script:scan.ollamaOnline){$o=Get-Command ollama -ErrorAction SilentlyContinue;if(-not $o){$o=Get-Command (Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe')};$env:OLLAMA_HOST='127.0.0.1:11434';Start-Process -FilePath $o.Source -ArgumentList 'serve' -WindowStyle Hidden;Start-Sleep -Seconds 2}
     $script:scan=Scan;$script:status='Local model inventory refreshed'
    }
    'finish'{
     if(-not $script:scanAuthorized -or -not $script:scan){throw 'Authorize and complete the computer scan first'}
     Connect-Workstation $b.mode $b.model
    }
    'reconnect'{
     if(-not $Reconnect -or $b.approved -isnot [bool] -or -not $b.approved){throw 'Explicit reconnect permission required'}
     $savedProfile=Get-WorkstationProfile
     if(-not $savedProfile){throw 'Open guided setup to save this workstation profile.'}
     try{Connect-Workstation $(if($MarketOnly){'core'}else{$savedProfile.mode}) $savedProfile.model -ReuseProfile}
     finally{if(-not $script:scanAuthorized){$script:scan=$null}}
    }
    'close'{$script:done=$true;$script:status='Setup closed'}
    default{throw 'Unknown action'}
   }
   Reply $ctx 200 (Get-State)
  }catch{$script:queue=@();$script:status=$_.Exception.Message;try{Reply $ctx 400 @{error=$script:status}}catch{}}
 }
}catch{
 Write-SetupLog ("Setup Center failed: "+$_.Exception.GetType().Name+" (line "+$_.InvocationInfo.ScriptLineNumber+")")
 throw
}finally{
 if($listener){$listener.Close()}
 if($reopen){$reopen.Dispose()}
}
