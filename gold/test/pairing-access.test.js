import test from 'node:test';
import assert from 'node:assert/strict';
import {securityHeaders} from '../auth.js';
import actions from '../../api/gold/actions.js';
test('same-origin form submissions preserve Origin without leaking cross-origin referrers',()=>{const headers={};securityHeaders({setHeader:(k,v)=>headers[k]=v});assert.equal(headers['Referrer-Policy'],'same-origin');assert.match(headers['Content-Security-Policy'],/form-action 'self'/);});
test('unauthenticated pairing is redirected to sign-in, never accepted',async()=>{const headers={};const res={setHeader:(k,v)=>headers[k]=v,end:()=>{}};await actions({method:'POST',headers:{origin:'https://treasury.suezcanal.xyz'},body:{action:'register-mt5'}},res);assert.equal(res.statusCode,303);assert.equal(headers.Location,'/?auth=retry');});
