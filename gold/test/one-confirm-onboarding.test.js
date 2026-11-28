import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderDashboard} from '../dashboard.js';

const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

test('first-time access opens its own dialog and Start goes straight to reconnect',()=>{
 assert.match(renderDashboard({}), /id="first-time-access"/);
 assert.match(renderDashboard({}), /href="treasury:\/\/reconnect" data-text>Start Treasury/);
});

test('guided setup starts automatically after the approved plan',()=>{
 const setup=read('public/treasury-setup-center.ps1');
 assert.doesNotMatch(setup,/READY TO CONNECT|Authorize reconnect/);
 assert.match(setup,/Complete-ApprovedPlan/);
});

test('managed research checks the model without requesting READY and preserves per-question consent',()=>{
 const agent=read('public/treasury-research-agent-v0.7.ps1');
 assert.doesNotMatch(agent,/type READY/i);
 assert.match(agent,/Invoke-LocalReview @\{question='Explain the synthetic spread/);
 assert.match(agent,/Type LOCAL to approve this analysis/);
});
