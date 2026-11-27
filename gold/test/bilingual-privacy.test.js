import {renderAccountDashboard} from '../account-dashboard.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {renderDashboard} from '../dashboard.js';
import {renderDraftForm} from '../draft-form.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('wallet has both setup actions and a visible data disclosure before pairing',()=>{
 const html=renderAccountDashboard({});
 assert.match(html,/href="treasury:\/\/reconnect"/);assert.match(html,/Download Treasury Launcher/);
 assert.match(html,/id="device-pair"[^>]*data-text[^>]*>Pair device/);
 assert.match(html,/href="\/privacy.html"/);
 assert.match(html,/Passwords stay in MetaTrader/);
 assert.match(html,/Strategy drafts are shared with the team/);
 assert.match(html,/Logging out alone does not stop the connector/);
 assert.ok(html.indexOf('/treasury-text.js')<html.indexOf('/treasury-account.js'));
});
test('language switching translates static copy without changing data or selection',()=>{
 const el={dataset:{text:''},textContent:'Copy prompt'};
 const sections=['en','aeb'].map(languageSection=>({dataset:{languageSection},hidden:false}));
 const buttons=['en','aeb'].map(lang=>({dataset:{lang},classList:{toggle(){}},setAttribute(){},addEventListener(_,fn){this.click=fn}}));
 const document={documentElement:{},body:{classList:{toggle(){}}},querySelectorAll(q){return q==='[data-text]'?[el]:q==='[data-language-section]'?sections:q==='[data-lang]'?buttons:[];}};
 const window={dispatchEvent(){}};
 const context={window,document,localStorage:{getItem(){return 'aeb'},setItem(){}},CustomEvent:class{}};
 runInNewContext(read('../../public/treasury-text.js'),context);
 runInNewContext(read('../../public/treasury-locale.js'),context);
 assert.equal(el.textContent,'انسخ أمر التثبيت');assert.equal(window.TreasuryText('Connected'),'مربوط');
 assert.equal(window.TreasuryText('100,000 USD'),'100,000 USD');
 assert.equal(sections[0].hidden,true);assert.equal(sections[1].hidden,false);
 buttons[0].click();assert.equal(el.textContent,'Copy prompt');assert.equal(document.documentElement.lang,'en');
});
test('disclosure identifies data flows, consent, shared drafts and retention limitation in both languages',()=>{
 const p=read('../../public/privacy.html');
 for(const re of [/data-language-section="en"/,/data-language-section="aeb"/,/full MT5 account number/,/Windows Credential Manager/,/OpenAI API/,/image-analysis consent checkbox/,/store:false/,/not an automatic deletion policy/,/Vercel/,/Supabase/,/Shared strategy drafts/,/formal privacy policy/])assert.match(p,re);
 assert.match(renderDraftForm(),/Drafts are shared with authorized team members/);
 const research=read('../../api/gold/research.js');
 assert.match(research,/body.allow_vision===true/);assert.match(research,/wantsVision\?await analyzeScreenshot/);
});
test('installer and launcher show bilingual pairing guidance while preserving read-only operation',()=>{
 const ps=read('../../public/treasury-connect-v3.4.ps1');
 assert.equal(ps.charCodeAt(0),0xfeff);
 assert.match(ps,/كود الربط/);assert.match(ps,/Windows Credential Manager/);
 assert.match(ps,/No broker orders/);assert.doesNotMatch(ps,/order_send\(/);
 assert.match(ps,/تمّ التثبّت من Windows x64/);
});
