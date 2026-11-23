import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parameters,validateSettings } from '../store.js';

const preset=()=>Object.fromEntries(Object.entries(parameters).map(([key,definition])=>[key,definition[3]]));

test('custom stop/target and trading window are saved in validated settings',()=>{
 const config=validateSettings({...preset(),stopMode:'percent',stopValue:1.5,targetMode:'usd',targetValue:12,
   entryCondition:'ma_crossover',tradeWindowStart:'08:30',tradeWindowEnd:'12:45',
   customVariables:'[{"name":"volatility_threshold","value":0.4}]'});
 assert.equal(config.rules.stopMode,'percent');
 assert.equal(config.rules.stopValue,1.5);
 assert.equal(config.rules.tradeWindowStart,'08:30');
 assert.equal(config.rules.customVariables[0].name,'volatility_threshold');
});

test('unsafe parameters and malformed variable names are rejected',()=>{
 assert.throws(()=>validateSettings({...preset(),stopMode:'percent',stopValue:30}),RangeError);
 assert.throws(()=>validateSettings({...preset(),tradeWindowStart:'40:01'}),RangeError);
 assert.throws(()=>validateSettings({...preset(),customVariables:'[{"name":"<script>","value":1}]'}),RangeError);
});

test('observe-only mode can be saved without enabling automatic entry',()=>{
 assert.equal(validateSettings({...preset(),entryCondition:'observe_only'}).rules.entryCondition,'observe_only');
});
