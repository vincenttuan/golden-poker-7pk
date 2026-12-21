import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ranks,rankIndex,rankBadge,addRankGuide} from '../dist/rank-badges.js';
import {mountChallenge} from '../dist/challenge-panel.js';
import {setupLeaderboard} from '../dist/leaderboard.js';

function element(tag){
 return {tag,children:[],setAttribute(){},addEventListener(){},after(el){this.next=el;},
  append(...items){this.children.push(...items);},replaceChildren(){this.children=[];}};
}
const doc={createElement:element};
test('five badges use exact current balance thresholds and not unsettled winnings',()=>{
 assert.deepEqual(ranks.map(r=>r[1]),['新手','高手','大師','賭王','賭神']);
 for(const [i,min] of [0,10000000,50000000,200000000,2000000000].entries()){
  assert.equal(rankIndex(min),i);
  if(i)assert.equal(rankIndex(min-1),i-1);
  assert.ok(rankBadge(doc,i).innerHTML.endsWith('</svg>'+ranks[i][1]));
 }
 assert.equal(rankIndex(Number.MAX_SAFE_INTEGER),4);
 const status=element('p');addRankGuide(doc,status);
 assert.equal(status.next.tag,'details');
 assert.deepEqual(status.next.children[1].children.filter(x=>x.tag==='dd').map(x=>x.textContent),
 ['未滿 1,000 萬','1,000 萬 起，未滿 5,000 萬','5,000 萬 起，未滿 2 億','2 億 起，未滿 20 億','20 億 以上']);
});
test('live leaderboard renders badge next to developer-only presence, without a new subscription',()=>{
 const nodes={},document={...doc,getElementById:id=>nodes[id]??=element(id)};
 const board=setupLeaderboard({document});
 const meta=()=>nodes.leaderboardBody.children[0].children[1].children[0].children[0].children[1].children;
 board.session({uid:'u'});board.update({u:{credits:9999999,win:1000000}});
 assert.equal(meta().length,1);assert.match(meta()[0].innerHTML,/新手/);
 board.session({uid:'u',email:'vincenttuan@gmail.com',emailVerified:true});board.update({u:{credits:10000000}});
 board.presence({u:{online:true}});assert.equal(meta().length,2);assert.match(meta()[0].innerHTML,/高手/);assert.match(meta()[1].textContent,/在線/);
 board.update({u:{credits:9999999}});assert.match(meta()[0].innerHTML,/新手/);
});
test('game and controller keep server rate checks while omitting numeric hints and detailed controls',t=>{
 const original=globalThis.document;globalThis.document=doc;t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document;});
 const anchor=element('div'),widget=mountChallenge(anchor);
 widget.update({credits:20000000},true,true);
 assert.deepEqual(widget.payload(),{rateRevision:0,seenBp:1250});
 assert.doesNotMatch(anchor.next.textContent,/高手規則|%/);assert.match(anchor.next.textContent,/強制未中獎/);
 assert.equal(anchor.next.children.length,0);
 widget.update({credits:20000000},true,true,{revision:1,challenge:[15,20,50,80]});
 assert.deepEqual(widget.payload(),{rateRevision:1,seenBp:1625});
 widget.update({credits:19999990,dealTerms:{bp:1250}},false,true);
 assert.equal(widget.bp,1250);
 widget.update({credits:9999999},true,true);
 assert.equal(anchor.next.hidden,true);assert.deepEqual(widget.payload(),{});
 widget.update({credits:20000000},true,true,{revision:-1});assert.equal(widget.ready,false);
 widget.reset();assert.equal(widget.ready,false);assert.equal(anchor.next.hidden,true);
 for(const f of ['tv/control.js','tv/tv.js','ui.js']){
  const src=readFileSync(new URL('../dist/'+f,import.meta.url),'utf8');
  assert.doesNotMatch(src,/challengeLabel|challenge\.bp\s*\/\s*100|高手規則/);
 }
});
