import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {chooseServerDeal,dealControlRate} from '../server/deal-control.js';
import {evaluate,formulaDeck,formulaTarget} from '../dist/engine.js';
import {initializeRecord,planAction,safeView} from '../server/game.js';
const policy={threshold:1000,rampEnd:2000,lossPercent:80};
let seed=17;function deck(){const d=Array.from({length:54},(_,i)=>i);for(let i=53;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=seed%(i+1);[d[i],d[j]]=[d[j],d[i]];}return d;}
test('threshold is strict, disabled control leaves original first deal unchanged',()=>{
 for(const [credits,p] of [[999,policy],[1000,policy],[1001,null]]){
  const original=deck();let calls=0;
  const selected=chooseServerDeal({credits,mode:'formula',policy:p,deck:()=>{calls++;return original;},formula:()=>1,roll:()=>assert.fail('below threshold cannot draw gate')});
  assert.equal(selected.control.active,false);assert.equal(calls,1);assert.equal(selected.deck,original);
 }
});
test('gate has exactly configured integer percentage and leaves remaining bucket unscreened',()=>{
 let controlled=0;
 for(let roll=0;roll<100;roll++){
  let calls=0;const selected=chooseServerDeal({credits:2000,mode:'random',policy,deck:()=>{calls++;return deck();},formula:()=>1,roll:max=>{assert.equal(max,10000);return roll*100;}});
  controlled+=selected.control.controlledLoss;
  if(roll<80)assert.equal(evaluate(selected.deck.slice(0,7)).multiplier,0);else assert.equal(calls,1);
 }
 assert.equal(controlled,80);
});

test('gradual rate starts at zero, grows smoothly, caps, and falls with current credit',()=>{
 for(const [credits,expected] of [[999,0],[1000,0],[1001,8],[1250,2000],[1500,4000],[1750,6000],[1999,7992],[2000,8000],[3000,8000]])assert.equal(dealControlRate(credits,policy),expected);
 let previous=0;for(let credits=0;credits<3000;credits++){
   const rate=dealControlRate(credits,policy);assert.ok(rate>=previous&&rate<=8000);assert.ok(rate-previous<=8);previous=rate;
 }
 for(const credits of [3000,2000,1500,1000])assert.equal(dealControlRate(credits,policy),Math.max(0,Math.min(8000,(credits-1000)*8)));
 assert.equal(dealControlRate(2000,null),0);
});
test('fractional percentage gate uses exact basis point boundary and bypasses zero rate',()=>{
 for(const [credits,roll,expected] of [[1001,7,true],[1001,8,false],[1250,1999,true],[1250,2000,false],[1500,3999,true],[1500,4000,false],[2500,7999,true],[2500,8000,false]]){
  const selected=chooseServerDeal({credits,mode:'formula',policy,deck,formula:()=>1,roll:max=>{assert.equal(max,10000);return roll;}});
  assert.equal(selected.control.controlledLoss,expected);assert.equal(selected.control.effectiveLossPercent,dealControlRate(credits,policy)/100);
 }
 const wide={...policy,rampEnd:10000000};
 const selected=chooseServerDeal({credits:1001,mode:'random',policy:wide,deck,formula:()=>1,roll:()=>assert.fail('zero rate must skip gate')});
 assert.equal(selected.control.controlledLoss,false);
});
test('forced losing formula decks preserve all 54 cards and all exact mnemonic positions',()=>{
 for(const times of [1,2])for(let i=0;i<30;i++){
  const selected=chooseServerDeal({credits:1001,mode:'formula',policy,deck,formula:()=>times,roll:()=>0});
  const actual=formulaDeck(selected.deck,selected.formula);
  assert.equal(new Set(actual).size,54);assert.equal(evaluate(actual.slice(0,7)).multiplier,0);
  for(let source=0;source<3;source++)assert.equal(actual[source+4],formulaTarget(actual[source],times));
 }
});
test('control is fixed only on deal, cannot be bypassed by ante deduction and never leaks publicly',()=>{
 let record=initializeRecord(1);record.game.credits=1001;let calls=0;
 const c={game:'7pk',rulesVersion:1,action:'deal',payload:{bet:100,mode:'formula'},revision:0,requestId:randomUUID()};
 record=planAction(record,c,{now:1000,selectDeal:s=>{calls++;assert.equal(s.credits,1001);return chooseServerDeal({credits:s.credits,mode:'formula',policy,deck,formula:()=>1,roll:()=>0});}}).record;
 assert.equal(record.game.credits,901);assert.equal(record.dealControl.active,true);
 for(let i=0;i<3;i++)record=planAction(record,{...c,action:'advance',payload:{raise:false},revision:record.revision,requestId:randomUUID()},{now:2000+i*1000,selectDeal:()=>assert.fail('in-progress hand changed')}).record;
 assert.equal(calls,1);assert.equal(record.game.win,0);
 const view=safeView(record);for(const field of ['dealControl','threshold','rampEnd','lossPercent','effectiveLossPercent','controlledLoss','monitor'])assert.equal(view[field],undefined);
});
test('candidate exhaustion fails before any balance is committed',()=>{
 assert.throws(()=>chooseServerDeal({credits:1001,mode:'random',policy,deck:()=>Array.from({length:54},(_,i)=>i),formula:()=>1,roll:()=>0}),/Unable to prepare/);
});
