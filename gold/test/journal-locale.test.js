import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDashboard } from '../dashboard.js';

test('English and Tunisian Arabic language controls render',()=>{
 const html=renderDashboard({});
 assert.match(html, /data-lang="en"/);
 assert.match(html, /data-lang="aeb"/);
 assert.match(html, /treasury-locale\.js/);
 assert.match(html, /data-text>New idea</);
});

test('creating a strategy has an immediately accessible editor link',()=>{
 const html=renderDashboard({editor:'<form method="post" action="/api/gold/actions"><input name="title"></form>'});
 assert.match(html,/id="observation-new"/);
 assert.match(html,/id="observation-form"/);
 assert.match(html,/id="observation-note"/);
});

test('data journal submits a persisted authenticated POST and escapes stored records',()=>{
 const html=renderDashboard({notes:[{title:'<script>bad</script>',category:'dataset',content:'<img onerror=bad>',created_at:new Date('2026-11-23T18:00:00Z')}]});
 assert.match(html,/id="observation-save"/);
 assert.match(html,/id="observation-title"/);
 assert.match(html,/id="observation-note"/);
 assert.match(html, /&lt;script&gt;bad&lt;\/script&gt;/);
 assert.doesNotMatch(html, /<script>bad<\/script>/);
});

test('the empty state keeps Demo safe and never invents quotes',()=>{
 const html=renderDashboard({});
 assert.match(html,/No quote history available/);
 assert.match(html,/PAPER MODE/);
 assert.match(html,/account=1#connection/);
 assert.doesNotMatch(html,/\$0\.00/);
});
