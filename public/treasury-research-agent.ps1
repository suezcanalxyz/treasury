# Treasury Research Agent v0.1 — user-controlled preflight and synthetic test only.
param([switch]$Test,[ValidateSet('qwen2.5-coder:3b','qwen2.5-coder:7b','qwen2.5-coder:14b')][string]$Model='qwen2.5-coder:7b')
$ErrorActionPreference='Stop'
$root=Join-Path $env:LOCALAPPDATA 'TreasuryResearchAgent'
New-Item -ItemType Directory -Force -Path $root | Out-Null
$open=Get-Command opencode -ErrorAction SilentlyContinue
$ollama=Get-Command ollama -ErrorAction SilentlyContinue
$drive=Get-PSDrive -Name ([IO.Path]::GetPathRoot($root).TrimEnd('\').TrimEnd(':'))
Write-Host "Treasury Research Agent | read-only pilot"
Write-Host ("Free disk GB: {0:N1}" -f ($drive.Free/1GB))
Write-Host ("RAM GB: {0:N1}" -f ((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB))
if(-not $open){Write-Host 'OpenCode not found. Install from https://opencode.ai/docs/ and rerun.';return}
$version=(& $open.Source --version | Out-String).Trim()
Write-Host "OpenCode: $version"
if(-not $ollama){Write-Host 'Ollama not found. Optional installer: https://ollama.com/download/windows';return}
& $ollama.Source list
if(-not $Test){Write-Host "Preflight complete. No model downloaded and no private file read. Rerun this script with -Test to use a synthetic sample.";return}
if($version -notmatch '(^|\s)2\.'){throw 'Synthetic integration test requires OpenCode v2. No changes made to your existing configuration.'}
$inventory=Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 5
if(-not ($inventory.models | Where-Object {$_.name -eq $Model})){throw "Model missing. If you want to download it, run ollama pull $Model first."}
$testDir=Join-Path $root ('smoke-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testDir | Out-Null
$config=@{ model="ollama/$Model"; providers=@{ollama=@{settings=@{baseURL='http://127.0.0.1:11434/v1'}}}; permissions=@(@{action='*';resource='*';effect='deny'}); policies=@(@{action='provider.use';resource='*';effect='deny'},@{action='provider.use';resource='ollama';effect='allow'},@{action='tool.use';resource='*';effect='deny'},@{action='mcp.use';resource='*';effect='deny'},@{action='skill.use';resource='*';effect='deny'},@{action='websearch.use';resource='*';effect='deny'})}
$config | ConvertTo-Json -Depth 12 | Set-Content -Encoding UTF8 (Join-Path $testDir 'opencode.json')
Push-Location $testDir
try {
 Write-Host 'Synthetic smoke test only. No actual Treasury data or credentials.'
 & $open.Source run --standalone --model "ollama/$Model" 'Synthetic example only: XAUUSD bid 2000 ask 2000.2, 10 simulated trades, realized PnL -2 USD. Explain spread, loss, and what is unknown. Do not use tools. No prediction or order.'
 if($LASTEXITCODE -ne 0){throw 'OpenCode smoke test failed'}
}finally{Pop-Location}
Write-Host 'Review the result manually. This is not a security certification or an automated connection.'
