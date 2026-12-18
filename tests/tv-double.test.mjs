import test from 'node:test';import assert from 'node:assert/strict';
import {doubleDisplay,createDoubleRenderer} from '../dist/tv-preview/double-ui.js';
import {demonstration,view} from '../dist/tv-preview/model.js';
const base={...view(demonstration('double')),win:40,doubles:0,doubleCard:null,doubleOutcome:null};
test('TV double lamps only invite legal guesses; limit, loss, collect and dealing cannot invite more guesses',()=>{
 assert.ok(doubleDisplay(base).canGuess);assert.ok(base.hand.length===7);
 for(const v of [{...base,doubles:5},{...base,win:0,doubleOutcome:'lose',doubleCard:0},{...base,win:0},{...base,phase:'STAGE_1'}])assert.equal(doubleDisplay(v).canGuess,false);
 assert.equal(doubleDisplay({...base,win:0}).visible,false);
 assert.match(doubleDisplay({...base,doubles:5}).hint,/收分/);
});
test('revealed A is small, 8/K big, 7 neutral; tie preserves next challenge',()=>{
 for(const [card,side] of [[12,'small'],[4,'small'],[6,'big'],[11,'big'],[5,null]])assert.equal(doubleDisplay({...base,doubleCard:card,doubleOutcome:'win'}).side,side);
 const tie=doubleDisplay({...base,phase:'DOUBLE',doubleCard:5,doubleOutcome:'tie'});assert.equal(tie.side,null);assert.equal(tie.canGuess,true);assert.match(tie.result,/獎分保留/);assert.match(tie.hint,/第 1／5/);
});
function element(){const classes=new Set();return {hidden:false,textContent:'',classes,classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),toggle:(x,on)=>on?classes.add(x):classes.delete(x)}};}
test('each alternating lamp has one matching sound cue; result and collect stop cadence',()=>{
 const row=element(),small=element(),big=element(),sounds=[];let tick=null;
 const render=createDoubleRenderer({row,small,big,caption:element(),rule:element(),onPulse:s=>sounds.push(s),setPulse:fn=>{tick=fn;return 1;},clearPulse:()=>tick=null});
 render(base);assert.equal(sounds.at(-1),'small');assert.ok(small.classes.has('lamp-on'));
 tick();assert.equal(sounds.at(-1),'big');assert.ok(big.classes.has('lamp-on'));assert.ok(!small.classes.has('lamp-on'));
 render(base);assert.equal(sounds.length,2);
 render({...base,win:0,doubleCard:6,doubleOutcome:'lose'});assert.equal(tick,null);assert.equal(sounds.length,2);
});
test('result holds then alternates; duplicate frame does not restart timer; collect cancels pending animation',()=>{
 const row=element(),small=element(),big=element(),caption=element(),rule=element(),timers=new Map();let id=0;
 const render=createDoubleRenderer({row,small,big,caption,rule,setPulse:()=>99,clearPulse:()=>{},setTimer:fn=>{timers.set(++id,fn);return id;},clearTimer:n=>timers.delete(n)});
 render(base);assert.ok(row.classes.has('double-waiting'));
 const win={...base,doubles:1,doubleCard:6,doubleOutcome:'win',win:80};render(win);assert.ok(big.classes.has('revealed'));assert.ok(!row.classes.has('double-waiting'));assert.equal(timers.size,1);
 render(win);assert.equal(id,1);
 [...timers.values()][0]();assert.ok(row.classes.has('double-waiting'));assert.ok(!big.classes.has('revealed'));timers.clear();
 render({...win,doubles:2,doubleCard:11});assert.equal(timers.size,1);
 render({...base,win:0});assert.equal(timers.size,0);assert.equal(small.hidden,true);assert.ok(!row.classes.has('double-waiting'));
 render({...win,doubles:5});assert.equal(timers.size,0);assert.ok(big.classes.has('revealed'));assert.match(rule.textContent,/收分/);
});
