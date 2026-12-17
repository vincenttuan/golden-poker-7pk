import test from 'node:test';import assert from 'node:assert/strict';
import {leaderboardEntry,rankLeaderboard,TrialLeaderboardSync} from '../dist/leaderboard.js';
const storage={getItem:()=>null,setItem:()=>{}};
test('top 100 uses competition ranks, includes zero, rejects bad balances',()=>{
 const ranked=rankLeaderboard({a:{credits:100},b:{credits:100},c:{credits:0},bad:{credits:-1},bad2:{credits:1.5}});
 assert.deepEqual(ranked.map(r=>[r.uid,r.rank]),[['b',1],['a',1],['c',3]]);
 assert.equal(rankLeaderboard(Object.fromEntries(Array.from({length:150},(_,i)=>['u'+i,{credits:i}]))).length,100);
});
test('ranking projection excludes email, hands and arbitrary image hosts',()=>{
 assert.deepEqual(leaderboardEntry({displayName:'user@example.com',photoURL:'https://evil.test/me',email:'secret'},{credits:0,revision:2,deck:[1],hand:[2]}),{name:'玩家',photoURL:'',credits:0,revision:2});
 assert.equal(leaderboardEntry({displayName:'王'.repeat(60)}, {credits:330,revision:3}).name.length,40);
});
test('ranking writes serialize and reject older local revisions; auth switching discards queued work',async()=>{
 let current=null,writeCount=0,release;const calls=[];
 const api={ref:(_,p)=>p,serverTimestamp:()=>({'.sv':'timestamp'}),runTransaction:async(path,fn)=>{calls.push(path);if(calls.length===1)await new Promise(r=>release=r);const next=fn(current);if(next){current=next;writeCount++;}}};
 const sync=new TrialLeaderboardSync(api,{}, {storage});const user={uid:'alice',displayName:'Alice'};sync.session(user);
 sync.publish(user,{credits:990,revision:1});sync.publish(user,{credits:1300,revision:3});release();
 await new Promise(r=>setImmediate(r));assert.equal(current.credits,1300);assert.equal(current.verified,false);assert.equal(writeCount,2);
 sync.publish(user,{credits:100,revision:2});await new Promise(r=>setImmediate(r));assert.equal(current.credits,1300);
 sync.session({uid:'bob'});sync.publish(user,{credits:9000,revision:4});await new Promise(r=>setImmediate(r));assert.equal(calls.length,3);
});
test('ranking subscribes only while open and authenticated, with a bounded indexed query',()=>{
 let starts=0,stops=0;const api={ref:(_,p)=>p,orderByChild:v=>v,limitToLast:n=>n,query:(...v)=>v,onValue:q=>{assert.deepEqual(q,['trialLeaderboard','credits',100]);starts++;return ()=>stops++;}};
 const sync=new TrialLeaderboardSync(api,{}, {storage});sync.watch(true);assert.equal(starts,0);sync.session({uid:'a'});sync.watch(true);sync.watch(false);assert.equal(starts,1);assert.equal(stops,1);sync.watch(true);sync.session(null);assert.equal(stops,2);
});
