import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeRecord,applyCommand,safeView,planAction} from '../server/game.js';
import {initializeMonitor,monitorProjection,publishMonitor} from '../server/monitor.js';
const now=Date.parse('2026-12-17T00:00:00Z');
const player={uid:'a',displayName:'玩家',photoURL:'https://lh3.googleusercontent.com/a/test'};
const cmd=(action,revision,payload={})=>({game:'7pk',rulesVersion:1,action,revision,payload,requestId:randomUUID()});
function memory(){let record=null,etag=0;return {read:()=>({value:structuredClone(record),etag:String(etag)}),compareAndSet:(uid,tag,value)=>{if(tag!==String(etag))return false;record=structuredClone(value);etag++;return true;}};}
function projectionStore(){const records=new Map();return {records,read:(path,uid)=>({value:records.get(path+'/'+uid)||null,etag:JSON.stringify(records.get(path+'/'+uid)||null)}),compareAndSet(path,uid,etag,value){if(etag!==JSON.stringify(records.get(path+'/'+uid)||null))return false;records.set(path+'/'+uid,structuredClone(value));return true;}};}

test('existing balance starts a marked baseline without changing game, revision or timestamps',()=>{
  const record=initializeRecord(now-10000);record.game.credits=2407150;record.revision=record.game.revision=761;
  const original=structuredClone(record),store=memory();store.compareAndSet('a','0',record);
  applyCommand(store,'a',cmd('load',0),{now});const after=store.read().value;
  assert.deepEqual(after.game,original.game);assert.equal(after.revision,761);assert.equal(after.updatedAt,original.updatedAt);
  assert.equal(after.monitor.sources.baseline,2407150);assert.equal(after.monitor.sources.legacy,true);
  assert.equal(after.monitor.auditSince,now);assert.deepEqual(after.monitor.audit.events,{});
  assert.equal(after.monitor.audit.headRevision,761);assert.equal(after.monitor.audit.oldestRevision,761);
});
test('new account, daily deduplication, ring wrap and cumulative sources agree exactly',()=>{
  const store=memory();applyCommand(store,'a',cmd('load',0),{now});
  assert.equal(store.read().value.monitor.sources.legacy,false);
  for(let i=0;i<40;i++){
    const c=cmd('daily',i),env={now:now+i*86400000};
    applyCommand(store,'a',c,env);const before=store.read().value;
    applyCommand(store,'a',c,env);assert.deepEqual(store.read().value,before);
  }
  const record=store.read().value,projection=monitorProjection(record,player);
  assert.equal(Object.keys(projection.audit.events).length,32);assert.equal(projection.audit.oldestRevision,9);
  assert.equal(projection.audit.headRevision,40);assert.equal(projection.summary.auditThroughRevision,40);
  assert.equal(projection.summary.sources.daily,6000);assert.equal(projection.summary.sources.unexplained,0);
  assert.equal(projection.summary.credits,6500);assert.equal(JSON.stringify(safeView(record)).includes('monitor'),false);
});
test('deals, raises, settlement, double and collection use separate credit and uncollected winnings',()=>{
  let record=initializeRecord(now);record.monitor=initializeMonitor(record,now,false);let tick=now;
  // 黑桃 2～8，能組成同花順。其餘牌放回牌堆，沒有重複牌。
  function act(action,payload={},extra={}){record=planAction(record,cmd(action,record.revision,payload),{now:tick+=1000,formula:()=>1,...extra}).record;}
  act('deal',{bet:10,mode:'random'},{deck:()=>Array.from({length:54},(_,i)=>i)});
  for(let i=0;i<3;i++)act('advance',{raise:true});
  let p=monitorProjection(record,player);assert.equal(p.summary.credits,460);assert.equal(p.summary.win,4000);
  assert.equal(p.summary.sources.spent,40);assert.equal(p.summary.latestResult.name,'同花順');
  const latest=p.summary.latestResult;act('guess',{choice:'big'},{card:()=>6});
  p=monitorProjection(record,player);assert.equal(p.summary.win,8000);assert.equal(p.audit.events.slot5.deltaCredits,0);
  act('collect');p=monitorProjection(record,player);assert.equal(p.summary.credits,8460);assert.equal(p.summary.sources.collected,8000);
  assert.equal(p.summary.sources.gameNet,7960);assert.equal(p.summary.sources.unexplained,0);assert.equal(p.summary.win,0);
  act('deal',{bet:10,mode:'random'},{deck:()=>Array.from({length:54},(_,i)=>i)});
  assert.deepEqual(monitorProjection(record,player).summary.latestResult,latest);
  const json=JSON.stringify(monitorProjection(record,player));
  for(const forbidden of ['"hand"','"deck"','"formula"','"email"','"token"','"jokerRanks"','"cards"'])assert.ok(!json.includes(forbidden));
});
test('failed CAS cannot publish an audit record or alter bankroll',()=>{
  const record=initializeRecord(now);record.monitor=initializeMonitor(record,now,false);
  const store={read:()=>({value:structuredClone(record),etag:'0'}),compareAndSet:()=>false};let published=0;
  assert.throws(()=>applyCommand(store,'a',cmd('daily',0),{now,onRecord:()=>published++}),{code:'conflict'});
  assert.equal(published,0);assert.deepEqual(record.monitor.audit.events,{});assert.equal(record.game.credits,500);
});
test('projection failures are repairable and older requests never regress either projection',()=>{
  let record=initializeRecord(now);record.monitor=initializeMonitor(record,now,false);
  const old=record;record=planAction(record,cmd('daily',0),{now:now+1000}).record;
  const store=projectionStore();const failing={...store,compareAndSet:(path,...args)=>path==='monitorPlayers'?false:store.compareAndSet(path,...args)};
  assert.throws(()=>publishMonitor(failing,player,record));assert.equal(store.records.get('auditEvents/a').headRevision,1);
  publishMonitor(store,player,record);assert.equal(store.records.get('monitorPlayers/a').revision,1);
  publishMonitor(store,player,old);assert.equal(store.records.get('monitorPlayers/a').revision,1);assert.equal(store.records.get('auditEvents/a').headRevision,1);
});
test('RTDB omitted empty event/risk fields can be restored on the next committed action',()=>{
  let record=initializeRecord(now);record.monitor=initializeMonitor(record,now,false);delete record.monitor.audit.events;
  record=planAction(record,cmd('daily',0),{now}).record;
  assert.equal(Object.keys(monitorProjection(record,player).audit.events).length,1);
});
