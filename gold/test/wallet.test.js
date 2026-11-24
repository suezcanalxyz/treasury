import test from 'node:test';
import assert from 'node:assert/strict';
import {validateWallet} from '../feed-policy.js';
const snapshot={balance:100000,equity:99990,margin:100,freeMargin:99890,profit:-10,currency:'USD',tradeMode:0,positions:1};
test('wallet validates demo and real account telemetry separately',()=>{assert.deepEqual(validateWallet(snapshot,'demo'),snapshot);assert.throws(()=>validateWallet(snapshot,'live'));assert.equal(validateWallet({...snapshot,tradeMode:2},'live').tradeMode,2);assert.throws(()=>validateWallet({...snapshot,tradeMode:1},'demo'));});
test('wallet rejects malformed numbers, currency and positions',()=>{for(const update of [{equity:NaN},{balance:'100'},{positions:-1},{currency:'<USD>'}])assert.throws(()=>validateWallet({...snapshot,...update},'demo'));assert.equal(validateWallet(null,'demo'),null);});
