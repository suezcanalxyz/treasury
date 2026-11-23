import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDashboard } from '../dashboard.js';

test('English and Tunisian Arabic language controls render',()=>{
 const html=renderDashboard({});
 assert.match(html, /data-lang="en"/);
 assert.match(html, /data-lang="aeb"/);
 assert.match(html, /treasury-locale\.js/);
 assert.match(html, /data-i18n="newStrategy"/);
});

test('creating a strategy has an immediately accessible editor link',()=>{
 const html=renderDashboard({editor:'<form method="post" action="/api/gold/actions"><input name="title"></form>'});
 assert.match(html,/data-show-editor/);
 assert.match(html, /href="\/\?strategy=new#strategy-lab"/);
 assert.match(html, /data-panel-content="editor"/);
});

test('data journal submits a persisted authenticated POST and escapes stored records',()=>{
 const html=renderDashboard({notes:[{title:'<script>bad</script>',category:'dataset',content:'<img onerror=bad>',created_at:new Date('2026-11-23T18:00:00Z')}]});
 assert.match(html, /name="action" value="save-note"/);
 assert.match(html, /name="note_title"/);
 assert.match(html, /name="note_content"/);
 assert.match(html, /&lt;script&gt;bad&lt;\/script&gt;/);
 assert.doesNotMatch(html, /<script>bad<\/script>/);
});

test('the empty state keeps Demo safe and never invents quotes',()=>{
 const html=renderDashboard({});
 assert.match(html,/No quote history available/);
 assert.match(html,/Live · Disabled/);
 assert.match(html,/Disconnected/);
 assert.doesNotMatch(html,/\$0\.00/);
});
