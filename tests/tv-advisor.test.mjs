import test from 'node:test';import assert from 'node:assert/strict';
import {advisorSnapshot,analyzeVisible} from '../dist/tv-preview/advisor.js';
import {formulaTarget} from '../dist/engine.js';
import {initial,act,view,demonstration} from '../dist/tv-preview/model.js';
const base={...view(demonstration()),hand:[0,null,2],phase:'STAGE_1',formulaRules:2,mode:'formula'};
test('advisor never reads hidden second card, private deck or internal formula selection',()=>{
 const hand=new Proxy([0,51,2],{get:(t,k)=>{if(k==='1')throw Error('hidden card');return t[k];}});
 const privateInput={...base,hand,get deck(){throw Error('deck');},get formula(){throw Error('formula');}};
 assert.deepEqual(analyzeVisible(privateInput),analyzeVisible(base));
 assert.equal(advisorSnapshot(privateInput).hand[1],null);
 assert.deepEqual(analyzeVisible({...base,formula:1,deck:[9,10]}),analyzeVisible({...base,formula:2,deck:[40,41]}));
});
test('formula mode starts with both carries, then derives the observed carry from positions 1 and 5',()=>{
 const first=analyzeVisible(base).prediction.join('\n');assert.match(first,/一帶、二帶兩種候選/);assert.match(first,/第 1 格.*第 5 格/);assert.match(first,/第 3 格.*第 7 格/);
 const revealed={...base,phase:'STAGE_2',hand:[0,null,2,40,formulaTarget(0,2)]};
 const next=analyzeVisible(revealed).prediction.join('\n');assert.match(next,/本局為「二帶」/);assert.notEqual(next,first);
 assert.match(analyzeVisible({...revealed,hand:[0,null,2,40,51]}).prediction.join(''),/不符合/);
});
test('sixth card produces only public inverse candidates, excluding visible cards',()=>{
 const v={...base,phase:'STAGE_3',hand:[0,null,2,40,formulaTarget(0,1),formulaTarget(11,1)]};
 assert.match(analyzeVisible(v).prediction.join(''),/第 2 格候選為.*沒有讀取暗牌/);
});
test('confirmed mnemonic deductions contribute to advice without opening the hidden card',()=>{
 const v={...base,phase:'STAGE_3',hand:[0,null,2,3,15,17]};
 assert.match(analyzeVisible(v).prediction.join(''),/口訣推演.*順子/);
 assert.match(analyzeVisible(v).suggestion,/口訣推演已有有利組合/);
 assert.doesNotMatch(analyzeVisible({...v,mode:'random'}).suggestion,/口訣推演/);
});
test('random-mode single-card odds use all unseen cards, do not apply formula or claim final win chance',()=>{
 const text=analyzeVisible({...base,mode:'random'}).prediction.join('\n');
 assert.match(text,/6／52（約 11.5%）/);assert.match(text,/11／52（約 21.2%）/);assert.match(text,/2／52（約 3.8%）/);
 assert.match(text,/不是最終中獎率/);assert.doesNotMatch(text,/一帶|二帶|預留/);
 const wild=analyzeVisible({...base,mode:'random',hand:[52,null,53]}).prediction.join('');assert.match(wild,/0／52（約 0.0%）/);
});
test('suggestion changes with bankroll, public strength, payout and five-double limit without modifying state',()=>{
 assert.match(analyzeVisible({...base,credits:0}).suggestion,/不足/);
 assert.match(analyzeVisible({...base,hand:[0,null,13,1,14],phase:'STAGE_2'}).suggestion,/有利組合/);
 assert.match(analyzeVisible(base).suggestion,/不加注/);
 const win={...base,phase:'SHOWDOWN',hand:[0,1,2,3,4,5,6],win:200,doubles:2};const saved=JSON.stringify(win);
 const advice=analyzeVisible(win);assert.match(advice.suggestion,/200/);assert.match(advice.prediction.join(''),/各 50%/);assert.equal(JSON.stringify(win),saved);
 assert.match(analyzeVisible({...win,doubles:5}).suggestion,/完成 5 關/);
 assert.match(analyzeVisible({...win,win:0,doubleOutcome:'lose'}).prediction.join(''),/不代表下一次/);
});
test('real phase transitions yield different descriptions; same visible snapshot stays consistent',()=>{
 let s=initial();const descriptions=[analyzeVisible(view(s))];s=act(s,'deal',{bet:10,mode:'random'},{deck:Array.from({length:54},(_,i)=>i)});descriptions.push(analyzeVisible(view(s)));
 for(let i=0;i<3;i++){s=act(s,'advance',{raise:false});descriptions.push(analyzeVisible(view(s)));}
 assert.equal(new Set(descriptions.map(x=>JSON.stringify(x))).size,5);
 assert.deepEqual(analyzeVisible(view(s)),analyzeVisible(view(s)));
});
