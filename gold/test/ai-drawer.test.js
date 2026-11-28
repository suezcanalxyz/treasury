import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';

test('AI drawer exposes icon controls and status without permanent setup instructions',()=>{
 const drawer=renderDashboard({}).split('<dialog id="ai-assistant-panel"')[1].split('</dialog>')[0];
 assert.match(drawer,/id="ai-settings"[^>]*aria-controls="ai-tools"/);
 assert.match(drawer,/id="ai-activity"[^>]*aria-controls="ai-activity-panel"/);
 assert.match(drawer,/id="node-model"/);
 assert.match(drawer,/id="node-timeline"/);
 assert.match(drawer,/href="treasury:\/\/setup"/);
 assert.match(drawer,/id="node-transcript"[\s\S]*id="node-question"/);
 assert.doesNotMatch(drawer,/LOCAL RESEARCH|Ask about the market or your paper strategies/);
});
