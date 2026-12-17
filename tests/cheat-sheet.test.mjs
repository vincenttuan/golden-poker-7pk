import test from 'node:test';
import assert from 'node:assert/strict';
import {formulaHints} from '../dist/cheat-sheet.js';
test('live formula hints use visible sources, correct suits, two-step formula and joker mapping',()=>{
  const one=formulaHints({hand:[37,null,0],formula:1}).join('\n');
  assert.match(one,/梅花♣K.*第 5 格.*黑桃♠K/);
  assert.match(one,/黑桃♠2.*第 7 格.*紅心♥4/);
  const two=formulaHints({hand:[53,null,52],formula:2}).join('\n');
  assert.match(two,/黑鬼.*方塊♦K/);assert.match(two,/紅鬼.*方塊♦4/);
});
test('hidden card and deck cannot influence predictions; inverse hints include ambiguous joker candidates',()=>{
  const hand=[37,null,0,44,11,24];
  const expected=formulaHints({hand,formula:1});
  const concealed=new Proxy([...hand],{get(target,key){if(key==='1')throw Error('Hidden card read');return target[key];}});
  assert.deepEqual(formulaHints({hand:concealed,formula:1}),expected);
  assert.match(expected.join('\n'),/第 2 格候選：黑桃♠K、黑鬼/);
  assert.match(expected.join('\n'),/並非揭露暗牌/);
});
test('collision and random mode never claim certain future cards or infer a different formula',()=>{
  const lines=formulaHints({hand:[37,null,0,11,12],formula:1}).join('\n');
  assert.match(lines,/不能據此判定另一種帶法/);assert.match(lines,/舊版撞牌可能順延/);
  assert.match(formulaHints({mode:'random',hand:[37,null,0],formula:1}).join(''),/口訣不適用/);
  assert.match(formulaHints({hand:[]}).join(''),/發牌後/);
  assert.equal(formulaHints({hand:[null,null,null],formula:2,exact:true}).length,1);
});
test('exact decks advertise reservation while legacy mismatches and corrupt exact data are distinguished',()=>{
  const hand=[37,null,0,44,11];
  const exact=formulaHints({hand,formula:1,exact:true}).join('\n');
  assert.match(exact,/目標牌已預留/);assert.match(exact,/符合本局公式目標/);assert.doesNotMatch(exact,/順延/);
  assert.match(formulaHints({hand,formula:1}).join('\n'),/舊版保留/);
  assert.match(formulaHints({hand:[37,null,0,11,12],formula:1,exact:true}).join('\n'),/牌局資料異常/);
});
