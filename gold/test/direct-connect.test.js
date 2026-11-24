import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {renderDashboard} from '../dashboard.js';
test('recognized account offers installed companion and versioned installation package',()=>{const html=renderDashboard();assert.match(html,/treasury-connect:\/\/open/);assert.match(html,/treasury-connect-windows-v2\.zip/);assert.match(html,/copy-install-command/);assert.match(html,/disabled>Start MT5 bot/);});
test('copyable installer command pins exact published archive; local handler accepts no URL arguments',()=>{const bytes=readFileSync(new URL('../../public/treasury-connect-windows-v2.zip',import.meta.url));const hash=createHash('sha256').update(bytes).digest('hex');const js=readFileSync(new URL('../../public/treasury-workspace.js',import.meta.url),'utf8');assert.ok(js.includes(hash));const cmd=readFileSync(new URL('../windows/Install-Treasury-Connect.cmd',import.meta.url),'utf8');assert.match(cmd,/Allow the Treasury website to open/);const handler=cmd.split(/\r?\n/).find(line=>line.includes('URL Protocol'));assert.ok(handler);assert.doesNotMatch(handler,/%1|%\*|Invoke-Expression/);assert.match(handler,/pythonw\.exe/);});
