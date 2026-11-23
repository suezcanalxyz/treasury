import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposeFromPrompt } from '../../api/gold/research.js';
import { analyzeScreenshot } from '../vision.js';

test('extracts only clearly written numeric suggestions',()=>{
 const a=proposeFromPrompt('stop loss 8, take profit 16; entry at 14:30');
 assert.deepEqual(a,{stopValue:8,targetValue:16,tradeWindowStart:'14:30'});
 assert.deepEqual(proposeFromPrompt('Screenshot with no measurable trading rules'),{});
});
test('accepts Tunisian Arabic strategy prompt labels and decimal commas',()=>{
 const a=proposeFromPrompt('وقف الخسارة 5,5 هدف الربح 12');
 assert.equal(a.stopValue,5.5);
 assert.equal(a.targetValue,12);
});
test('refuses out-of-range prompt values',()=>{
 assert.deepEqual(proposeFromPrompt('SL 2000 TP 20000'),{});
});
test('without a server key vision remains disabled and never fabricates pixels',async()=>{
 const backup=process.env.TREASURY_VISION_API_KEY;
 delete process.env.TREASURY_VISION_API_KEY;
 try {
  const result=await analyzeScreenshot({mimeType:'image/png',bytes:Buffer.from('test'),prompt:'read screenshot'});
  assert.equal(result.status,'unsupported');
  assert.deepEqual(result.suggestion,{});
 } finally { if(backup)process.env.TREASURY_VISION_API_KEY=backup; }
});
