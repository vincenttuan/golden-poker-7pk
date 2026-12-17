import test from 'node:test';
import assert from 'node:assert/strict';
import {formulaDeck,shuffledDeck,freshState,reduceAction,validSaved} from '../dist/engine.js';

const complete=prefix=>[...prefix,...Array.from({length:54},(_,i)=>i).filter(c=>!prefix.includes(c))];
// 以使用者的小抄對照表獨立驗證，不以引擎的 formulaTarget 當預期答案。
const mnemonic=[2,4,6,8,10,12,1,3,5,7,9,11,13],suitNext=[1,3,0,2];
function expected(card,times){
  let rank=card===52?1:card===53?13:card%13===12?1:card%13+2,suit=card>=52?0:Math.floor(card/13);
  for(let i=0;i<times;i++){rank=mnemonic[rank-1];suit=suitNext[suit];}
  return suit*13+(rank===1?12:rank-2);
}
function verify(cards,times){
  assert.equal(cards.length,54);assert.equal(new Set(cards).size,54);
  assert.deepEqual([...cards].sort((a,b)=>a-b),Array.from({length:54},(_,i)=>i));
  for(let i=0;i<3;i++)assert.equal(cards[i+4],expected(cards[i],times));
}

test('all 54 possible first cards obey the written mnemonic in both formula modes',()=>{
  for(let first=0;first<54;first++)for(const times of [1,2]){
    const dealt=formulaDeck(complete([first]),times);assert.equal(dealt[0],first);verify(dealt,times);
  }
});
test('reserved targets survive conflicting source cards, the fourth card and joker aliases',()=>{
  for(const prefix of [[12,13,29,4],[37,0,19,11],[52,12,53,11],[53,11,24,37]]){
    for(const times of [1,2])verify(formulaDeck(complete(prefix),times),times);
  }
  assert.throws(()=>formulaDeck(complete([0]),3));assert.throws(()=>formulaDeck(Array(54).fill(0),1));
});
test('20,000 shuffled formula decks retain all cards and all three exact mnemonic relations',()=>{
  for(let i=0;i<10000;i++){const deck=shuffledDeck();for(const times of [1,2])verify(formulaDeck(deck,times),times);}
});
test('formula is fixed before bets; random dealing and unfinished legacy hands remain intact',()=>{
  const deck=complete([37,0,19,11,12,13,14]);
  let raised=reduceAction(freshState(),'deal',{bet:10,mode:'formula'},{deck,formula:1}),checked=structuredClone(raised);
  assert.equal(raised.formulaRules,2);
  for(let i=0;i<3;i++){raised=reduceAction(raised,'advance',{raise:true});checked=reduceAction(checked,'advance',{raise:false});assert.ok(validSaved(raised));}
  assert.deepEqual(raised.hand,checked.hand);assert.deepEqual(raised.deck,checked.deck);verify([...raised.hand,...raised.deck],1);
  const random=reduceAction(freshState(),'deal',{bet:10,mode:'random'},{deck});assert.deepEqual([...random.hand,...random.deck],deck);
  let legacy={...freshState(),credits:990,totalBet:10,phase:'STAGE_1',formula:1,hand:deck.slice(0,3),deck:deck.slice(3)};
  for(let i=0;i<3;i++)legacy=reduceAction(legacy,'advance',{raise:false});
  assert.deepEqual(legacy.hand,deck.slice(0,7));assert.equal(legacy.formulaRules,undefined);
  if(legacy.win)legacy=reduceAction(legacy,'collect');
  const next=reduceAction(legacy,'deal',{bet:10},{deck,formula:2});assert.equal(next.formulaRules,2);verify([...next.hand,...next.deck],2);
});
