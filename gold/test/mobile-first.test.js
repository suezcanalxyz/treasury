import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';
import {renderDraftForm,draftFromForm} from '../draft-form.js';
import {mobileNav,mobileBroker} from '../mobile-nav.js';
import {readFileSync} from 'node:fs';
test('mobile tabs link the authenticated chart, builder, shared library and account, not duplicate mock pages',()=>{
 const nav=mobileNav('builder');
 assert.match(nav,/href="\/#gold-chart" data-mobile-view="chart"/);
 assert.match(nav,/href="\/#library-builder" data-mobile-view="builder" aria-current="page"/);
 assert.match(nav,/href="\/api\/workspace\?account=1" data-mobile-view="account"/);
 assert.match(nav,/href="\/api\/gold\/drafts\?account=all" data-mobile-view="library"/);
 assert.equal((nav.match(/<svg /g)||[]).length,4);
 const html=renderDashboard({});assert.match(html,/treasury-mobile-layout.css/);assert.match(html,/treasury-multiselect.js/);assert.match(html,/class="mobile-tabbar"/);
 assert.match(mobileBroker(),/https:\/\/www.metatrader.com\/en\/download\/mobile/);
 const css=readFileSync(new URL('../../public/treasury-mobile-layout.css',import.meta.url),'utf8');
 assert.match(css,/body\[data-treasury-view=strategy\] \.dashboard>\.sidebar\{display:none!important\}/);
});
test('single dropdown form accepts three selected intervals, rejects overflow',()=>{
 assert.equal((renderDraftForm().match(/data-multi="timeframes"/g)||[]).length,1);
 assert.throws(()=>draftFromForm(new URLSearchParams('intervals=1&intervals=5&intervals=15&intervals=60')),RangeError);
});
