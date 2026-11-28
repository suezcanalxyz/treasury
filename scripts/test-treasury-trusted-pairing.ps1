# Windows-only isolated smoke test for the trusted-device credential lifecycle.
$ErrorActionPreference='Stop'
$source=Join-Path $PSScriptRoot '../public/treasury-research-agent-v0.11.ps1'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path $source).Path,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Agent parser errors'}
foreach($name in @('Read-Secret','Save-Pairing','New-DeviceCredential','Get-DeviceDigest','Refresh-NodeSession','Send-Node')){
 $fn=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name},$true)
 if(-not $fn){throw "Missing function $name"}
 . ([scriptblock]::Create($fn.Extent.Text))
}
$root=Join-Path $env:TEMP ('treasury-trust-test-'+[guid]::NewGuid())
New-Item -ItemType Directory -Path $root|Out-Null
try{
 $Model='qwen3:1.7b'
 $pairingPath=Join-Path $root 'research-device.dpapi'
 $token=New-DeviceCredential
 if($token -cnotmatch '^[A-Za-z0-9_-]{43}$'){throw 'Invalid generated device credential'}
 if((Get-DeviceDigest $token) -cnotmatch '^[a-f0-9]{64}$'){throw 'Invalid device digest'}
 Save-Pairing
 $encrypted=[IO.File]::ReadAllText($pairingPath)
 if($encrypted.Contains($token)){throw 'Plaintext device credential'}
 if((Read-Secret ($encrypted|ConvertTo-SecureString)) -cne "$token|${Model}"){throw 'DPAPI roundtrip failed'}
 $trusted=$true;$script:sessionToken=$null;$script:sessionRefreshAt=[DateTime]::MinValue
 $script:issued=0;$script:lastSession=$null;$script:calls=0
 function Invoke-NodeRequest([object]$body,[string]$bearer){
  if($body.action -eq 'session'){
   if($bearer -cne $token){throw 'Wrong device credential'}
   $script:issued++;$script:lastSession=New-DeviceCredential
   return @{sessionToken=$script:lastSession;expiresInSeconds=1800}
  }
  if($trusted -and $bearer -cne $script:lastSession){throw 'Device credential used as session'}
  if(-not $trusted -and $bearer -cne $token){throw 'Legacy bearer changed'}
  $script:calls++
  return @{ok=$true}
 }
 $null=Send-Node @{action='poll'}
 $null=Send-Node @{action='heartbeat'}
 if($script:issued -ne 1 -or $script:calls -ne 2){throw 'Session not reused'}
 $first=$script:sessionToken
 $script:sessionRefreshAt=[DateTime]::UtcNow.AddSeconds(-1)
 $null=Send-Node @{action='heartbeat'}
 if($script:issued -ne 2 -or $first -ceq $script:sessionToken){throw 'Session not renewed'}
 $trusted=$false
 $null=Send-Node @{action='poll'}
 if($script:issued -ne 2 -or $script:calls -ne 4){throw 'Legacy compatibility failed'}
 'Trusted-device Windows tests: DPAPI, credential separation, session renewal and legacy compatibility passed'
}finally{Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue}
