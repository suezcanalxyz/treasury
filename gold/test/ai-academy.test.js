import test from 'node:test';
import assert from 'node:assert/strict';
import {renderAcademy} from '../ai-academy.js';
import {academySnapshot as s} from '../ai-academy-snapshot.js';
import {renderDashboard} from '../dashboard.js';
import {renderAccountDashboard} from '../account-dashboard.js';
test('academy exposes bounded dated aggregate, not a mastery or live score',()=>{
 assert.equal(s.live_sync,false);assert.equal(s.weight_training,false);assert.equal(s.production_ready,false);
 assert.equal(s.modules.reduce((n,m)=>n+m.study,0),s.study_examples);
 assert.ok(s.exams.every(e=>!('job_id' in e)));
 const h=renderAcademy({compact:true});
 assert.match(h,/Not live/);assert.match(h,/5\/5/);assert.match(h,/Not graded/);
 assert.match(h,/not a mastery score/);assert.match(h,/Open full Intelligence view/);
});
test('academy is rendered in the assistant drawer and account view',()=>{
 assert.match(renderDashboard({}),/id="ai-academy"/);
 assert.match(renderAccountDashboard({nickname:'Member'}),/id="ai-academy"/);
});
