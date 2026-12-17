import test from 'node:test';import assert from 'node:assert/strict';
import {evaluateFive,evaluate,evaluateVisible,freshState,reduceAction,validSaved,publicState,formulaDeck,formulaTarget,shuffledDeck,MAX_BET} from '../dist/engine.js';
const c=(rank,suit=0)=>suit*13+(rank===1?12:rank-2);
const deck=hand=>[...hand,...Array.from({length:54},(_,i)=>i).filter(c=>!hand.includes(c))];
const finish=(hand,raises=[false,false,false])=>{let s=reduceAction(freshState(),'deal',{bet:10,mode:'random'},{deck:deck(hand)});for(const raise of raises)s=reduceAction(s,'advance',{raise});return s;};
test('live paytable uses only revealed cards, including four-card two pairs',()=>{
 assert.equal(evaluateVisible([c(2),null,c(2,1)]),null);
 assert.equal(evaluateVisible([c(2),null,c(2,1),c(5),c(5,1)]).id,'twoPair');
 assert.equal(evaluateVisible([c(3),null,c(3,1),c(3,2),c(8)]).id,'threeThrees');
 assert.equal(evaluateVisible([c(3),null,c(3,1),52,c(8)]).id,'three');
});
test('all paytable categories and exact payout values, including two jokers',()=>{
 const cases=[['royal',500,[c(10),c(11),c(12),52,53]],['five',250,[c(3),c(3,1),c(3,2),52,53]],['straightFlush',100,[c(5),c(6),c(7),c(8),52]],['four',40,[c(9),c(9,1),c(9,2),52,c(2)]],['fullHouse',10,[c(5),c(5,1),c(5,2),c(8),c(8,1)]],['flush',7,[c(2),c(4),c(7),c(10),c(13)]],['straight',5,[c(2),c(3,1),c(4),c(5,2),52]],['three',3,[c(8),c(8,1),c(8,2),c(2),c(11)]],['threeThrees',15,[c(3),c(3,1),c(3,2),c(8),c(11)]],['twoPair',2,[c(2),c(2,1),c(8),c(8,1),c(11)]]];
 for(const [id,multiplier,hand] of cases){const r=evaluateFive(hand);assert.equal(r.id,id,hand.toString());assert.equal(r.multiplier,multiplier);}
});
test('pair/high card lose, A low straight and no wrapped straight',()=>{
 assert.equal(evaluateFive([c(1),c(1,1),c(4),c(8,1),c(11)]).multiplier,0);
 assert.equal(evaluateFive([c(1),c(2,1),c(3),c(4),c(5)]).id,'straight');
 assert.equal(evaluateFive([c(13),c(1,1),c(2),c(3),c(4)]).multiplier,0);
});
test('natural threes bonus applies only to a best three, never joker threes/full house/four',()=>{
 assert.equal(evaluateFive([c(3),c(3,1),52,c(8),c(11)]).id,'three');
 const full=evaluate([c(3),c(3,1),c(3,2),c(8),c(8,1),c(11),c(12,1)]);assert.equal(full.id,'fullHouse');assert.equal(full.multiplier,10);
 assert.equal(evaluate([c(3),c(3,1),c(3,2),52,c(8),c(11),c(12,1)]).id,'four');
});
test('seven select five considers all positions and kickers',()=>{
 const h=[c(2,1),c(10),c(11),c(3,2),c(12),c(13),c(1)];const r=evaluate(h);assert.equal(r.id,'royal');assert.deepEqual(r.indices,[1,2,4,5,6]);
 const pairs=evaluate([c(13),c(13,1),c(12),c(12,1),c(11),c(11,1),c(1,2)]);assert.equal(pairs.id,'twoPair');assert.ok(pairs.cards.includes(c(1,2)));assert.ok(!pairs.cards.includes(c(11)));
});
test('two jokers are distinct physical cards; invalid and duplicate cards rejected',()=>{
 assert.equal(evaluateFive([c(1),c(1,1),c(1,2),c(1,3),53]).id,'five');
 assert.throws(()=>evaluate([0,1,2,3,4,52,52]));assert.throws(()=>evaluateFive([0,1,2,3,54]));
});
test('1000 initial; exactly 3 decisions, 3→5→6→7, total stakes and public hidden card',()=>{
 let s=freshState();assert.equal(s.credits,1000);s=reduceAction(s,'deal',{bet:10,mode:'random'},{deck:deck([8,9,10,11,12,20,30])});
 assert.equal(s.phase,'STAGE_1');assert.equal(s.hand.length,3);assert.equal(s.credits,990);assert.equal(publicState(s).hand[1],null);assert.equal('deck' in publicState(s),false);
 for(const [n,phase] of [[5,'STAGE_2'],[6,'STAGE_3'],[7,'SHOWDOWN']]){s=reduceAction(s,'advance',{raise:true});assert.equal(s.hand.length,n);assert.equal(s.phase,phase);assert.ok(validSaved(s));}
 assert.equal(s.totalBet,40);assert.equal(s.credits,960);assert.equal(s.win,20000);assert.notEqual(publicState(s).hand[1],null);assert.throws(()=>reduceAction(s,'advance',{raise:true}));
 const paid=reduceAction(s,'collect');assert.equal(paid.credits,20960);assert.equal(paid.win,0);assert.throws(()=>reduceAction(paid,'collect'));
});
test('short bankroll can finish without a raise; no overdraw, duplicate deal, fractional/unsafe bets',()=>{
 let s=reduceAction({...freshState(),credits:5},'deal',{bet:5});assert.equal(s.credits,0);assert.throws(()=>reduceAction(s,'advance',{raise:true}));assert.throws(()=>reduceAction(s,'deal',{bet:5}));
 for(let i=0;i<3;i++)s=reduceAction(s,'advance',{raise:false});assert.equal(s.phase,'SHOWDOWN');assert.equal(s.totalBet,5);
 for(const bet of [0,-1,1.5,NaN,MAX_BET+1,1001])assert.throws(()=>reduceAction(freshState(),'deal',{bet}));
});
test('formula uses documented ranks and suits and avoids collision across full 54-card deck',()=>{
 assert.equal(formulaTarget(c(1),1),c(2,1));assert.equal(formulaTarget(c(1),2),c(4,3));assert.equal(formulaTarget(c(13),1),c(13,1));
 assert.equal(formulaTarget(52,1),c(2,1));assert.equal(formulaTarget(53,1),c(13,1));
 const collision=deck([c(1),c(2,1),c(4,3),c(5,2)]);const related=formulaDeck(collision,1);assert.equal(related[4],collision[1]);assert.ok(!related.slice(0,4).includes(related[4]));
 for(let i=0;i<300;i++){const d=shuffledDeck();for(const mode of [1,2]){const f=formulaDeck(d,mode);assert.equal(f.length,54);assert.equal(new Set(f).size,54);assert.equal(f[0],d[0]);for(let j=0;j<3;j++)assert.equal(f[j+4],formulaTarget(f[j],mode));}}
});
test('direct guess from winnings; seven ties enter DOUBLE and five wins need no extra action',()=>{
 let s=finish([8,9,10,11,12,20,30]);const win=s.win;
 s=reduceAction(s,'guess',{choice:'big'},{card:c(7)});assert.equal(s.win,win);assert.equal(s.doubles,0);assert.equal(s.phase,'DOUBLE');
 for(let i=1;i<=5;i++){s=reduceAction(s,'guess',{choice:i%2?'small':'big'},{card:i%2?c(1):c(13)});assert.equal(s.doubles,i);assert.equal(s.win,win*2**i);}
 assert.throws(()=>reduceAction(s,'guess',{choice:'big'},{card:c(8)}));assert.throws(()=>reduceAction(s,'double'));assert.ok(validSaved(s));
 assert.throws(()=>reduceAction(freshState(),'guess',{choice:'big'},{card:c(8)}));
 assert.throws(()=>reduceAction(reduceAction(s,'collect'),'guess',{choice:'big'},{card:c(8)}));
});
test('double loss zeros winnings only and collection while guessing is allowed',()=>{
 const start=reduceAction(finish([8,9,10,11,12,20,30]),'double');
 const loss=reduceAction(start,'guess',{choice:'small'},{card:c(8)});assert.equal(loss.win,0);assert.equal(loss.credits,start.credits);assert.equal(loss.phase,'SHOWDOWN');
 assert.equal(reduceAction(start,'collect').credits,start.credits+start.win);assert.throws(()=>reduceAction(start,'guess',{choice:'big'},{card:52}));
});
test('daily uses Taiwan midnight and is blocked during a hand',()=>{
 let s=reduceAction(freshState(),'daily',{}, {now:Date.parse('2026-12-16T15:59:00Z')});assert.equal(s.credits,1200);
 assert.throws(()=>reduceAction(s,'daily',{}, {now:Date.parse('2026-12-16T15:59:30Z')}));
 s=reduceAction(s,'daily',{}, {now:Date.parse('2026-12-16T16:00:00Z')});assert.equal(s.credits,1400);
 s=reduceAction(s,'deal',{bet:10});assert.throws(()=>reduceAction(s,'daily'));
});
test('1000 random rounds preserve deck uniqueness, best five, safe scores and valid state',()=>{
 let s=freshState();for(let i=0;i<1000;i++){if(s.credits<10)s=freshState();s=reduceAction(s,'deal',{bet:10,mode:i%2?'formula':'random'});for(let j=0;j<3;j++)s=reduceAction(s,'advance',{raise:s.credits>=s.bet&&j%2===0});assert.ok(validSaved(s));assert.equal(s.result.indices.length,5);assert.equal(new Set([...s.hand,...s.deck]).size,54);if(s.win)s=reduceAction(s,'collect');assert.ok(validSaved(s));}
});
