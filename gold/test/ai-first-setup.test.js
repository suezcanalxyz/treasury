import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';const w=readFileSync(new URL('../../public/treasury-setup-center.ps1',import.meta.url),'utf8');
test('scan consent is first; AI choice and installation are hidden initially',()=>{const h=w.slice(w.indexOf("$html=@'"),w.indexOf('</script></body></html>'));assert.match(h,/Do you want to use local AI\?/);assert.match(h,/<section id="scan-section">/);assert.match(h,/<section id="choice-section" hidden>/);assert.ok(h.indexOf('id="scan-section"')<h.indexOf('id="choice-section"'));assert.match(h,/id="authorize-scan">Check my computer/);assert.ok(h.indexOf('id="card-ai"')<h.indexOf('id="card-core"'));assert.ok(h.indexOf('id="choice-section"')<h.indexOf('id="hardware"'));assert.match(h,/<details class="scan-details">/);assert.match(h,/<section id="review" hidden>/);assert.match(h,/YES, WITH AI/);assert.match(h,/NO, WITHOUT AI/);assert.match(h,/v0\.7/);});
test('both choice buttons disabled before scan, compatibility checked again in local action',()=>{assert.match(w,/id="pick-ai" disabled/);assert.match(w,/id="pick-core" disabled/);assert.match(w,/aiReasons=\$aiReasons/);assert.match(w,/!scan\[m\+'Compatible'\]/);assert.match(w,/if\(-not \$script:scan.aiCompatible\)/);});

test('no scan at startup and privileged setup actions require explicit local scan consent',()=>{assert.match(w,/\$script:scanAuthorized=\$false/);assert.match(w,/\x27scan\x27\{if\(\$b.approved -isnot \[bool\] -or -not \$b.approved\)/);assert.doesNotMatch(w,/\$script:scan=Scan\s+Write-Host/);assert.equal((w.match(/if\(-not \$script:scanAuthorized -or -not \$script:scan\)/g)||[]).length,2);assert.match(w,/stage='review'/);assert.match(w,/stage='finish'/);});

test('package cards preview actual dependencies and installed model inventory, not assumed downloads',()=>{assert.match(w,/id="preview-core"/);assert.match(w,/id="preview-ai"/);assert.match(w,/id="existing-models"/);assert.match(w,/scan.models.filter\(m=>m.installed\)/);assert.match(w,/inventoryPending/);assert.match(w,/Verify models first/);assert.match(w,/id="verify-inventory"/);assert.match(w,/Confirm, install and start/);assert.match(w,/id="finish" hidden>Retry connection/);});

test('reconnect is a separate consent-gated path that reuses the saved profile and returns to Treasury',()=>{
 assert.match(w,/id="reconnect-section"/);
 assert.match(w,/action:'reconnect',approved:true/);
 assert.match(w,/if\(-not \$Reconnect -or \$b.approved -isnot \[bool\] -or -not \$b.approved\)/);
 assert.match(w,/Connect-Workstation .*\$savedProfile.model -ReuseProfile/);
 assert.match(w,/location.replace\('https:\/\/treasury.suezcanal.xyz\/'\+/);
});

test('startup detects MT5 and a saved profile before the full scan, and hides download for installed MT5',()=>{
 assert.match(w,/id="workstation-mt5"/);
 assert.match(w,/profile=\[bool\]\(Get-WorkstationProfile\);mt5=/);
 assert.match(w,/if\(reconnect&&!s.workstation.profile\)/);
 assert.match(w,/\$\('mt5-download-link'\)\.hidden=scan.mt5Detected/);
 assert.match(w,/compatible&&scan.coreReady&&scan.mt5Detected/);
});
