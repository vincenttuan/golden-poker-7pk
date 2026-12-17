import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {plan,validate,projections} from '../server/arcade-wallet.js';
import {initializeRecord,planAction,safeView} from '../server/game.js';
import {initializeMonitor} from '../server/monitor.js';
import {MAX_CREDITS} from '../dist/engine.js';
const now=1797500000000,game='golden-poker-7pk';
const profile={uid:'playerA',displayName:'玩家 A',photoURL:''};
const command=(action,revision,payload={})=>({game:'7pk',rulesVersion:1,action,revision,payload,requestId:randomUUID()});
function account(){const r=initializeRecord(now-1000);r.monitor=initializeMonitor(r,now-1000,false);return r;}
function transfer(overrides={}){const t={requestId:randomUUID(),sourceGame:game,sourceUid:'playerA',sourceName:'玩家 A',targetGame:'small-mary',targetUid:'playerB',targetName:'玩家 B',recipientMode:'other',amount:100,sourceRevision:0,at:now,...overrides};return {id:`${t.sourceGame}:${t.sourceUid}:${t.requestId}`,...t};}
function freezeDeep(value){if(value&&typeof value==='object'){Object.values(value).forEach(freezeDeep);Object.freeze(value);}return value;}
function deal(r){return planAction(r,command('deal',r.revision,{bet:10,mode:'random'}),{now:Math.max(now,r.lastActionAt||0)+1000,deck:()=>Array.from({length:54},(_,i)=>i),formula:()=>1}).record;}

test('pure outgoing plan updates bankroll, both revisions, safe state, monitor and permanent receipt',()=>{
  const r=freezeDeep(account()),t=freezeDeep(transfer()),out=plan(r,t,'outgoing',now);
  assert.equal(r.game.credits,500);assert.equal(out.record.game.credits,400);
  assert.equal(out.record.revision,1);assert.equal(out.record.game.revision,1);
  assert.equal(out.record.public.credits,400);assert.equal(out.receipt.afterCredits,400);
  assert.equal(out.record.arcadeTransfers.outgoing[t.id],out.receipt);
  assert.equal(out.record.monitor.sources.transferOut,100);assert.equal(out.record.monitor.sources.transferIn,0);
  assert.equal(out.record.monitor.sources.gameNet,0);assert.equal(out.record.monitor.sources.unexplained,0);
  assert.equal(out.record.monitor.audit.events.slot1.action,'transfer-out');
  assert.equal(out.record.monitor.audit.events.slot1.deltaCredits,-100);
  assert.equal(JSON.stringify(safeView(out.record)).includes('arcadeTransfers'),false);
});
test('incoming may preserve an active hand including hidden card and all private fields',()=>{
  const r=deal(account());r.customServerField={preserved:true};
  const t=transfer({sourceGame:'small-mary',targetGame:game,targetUid:'playerA'});
  const out=plan(freezeDeep(r),t,'incoming',now+2000),expected={...r.game,credits:590,revision:2};
  assert.deepEqual(out.record.game,expected);assert.deepEqual(out.record.customServerField,r.customServerField);
  assert.equal(out.record.public.hand[1],null);assert.equal(out.record.public.deck,undefined);
  assert.equal(out.record.monitor.sources.transferIn,100);assert.equal(out.record.monitor.sources.spent,10);
  assert.equal(out.record.monitor.sources.unexplained,0);
});
test('permanent receipt survives game ring rollover and duplicate succeeds after phase/revision/balance change',()=>{
  const t=transfer(),out=plan(account(),t,'outgoing',now);let r=out.record;
  for(let i=0;i<40;i++)r=planAction(r,command('daily',r.revision),{now:now+(i+1)*86400000}).record;
  r=deal(r);const before=structuredClone(r),retry=plan(r,t,'outgoing',now+41*86400000);
  assert.equal(retry.duplicate,true);assert.deepEqual(retry.record,before);assert.deepEqual(retry.receipt,out.receipt);
  assert.equal(Object.keys(r.monitor.audit.events).length,32);assert.equal(r.monitor.sources.unexplained,0);
  for(const patch of [{amount:101},{targetUid:'other'},{recipientMode:'self'},{sourceRevision:1},{at:now-1},{sourceName:'other'},{targetName:'other'}]){
    assert.throws(()=>plan(r,{...t,...patch},'outgoing',now+41*86400000),{code:'request-reused'});
  }
});
test('incoming receipt is independent from subsequent source revision and can retry without adding funds',()=>{
  const t=transfer({sourceGame:'small-mary',targetGame:game}),out=plan(account(),t,'incoming',now);
  assert.equal(plan(out.record,t,'incoming',now+1000).duplicate,true);
  assert.equal(plan(out.record,t,'incoming',now+1000).record.game.credits,600);
});
test('strict amounts, identifiers, direction, game, self-transfer and timestamps are rejected',()=>{
  for(const amount of [0,-1,100001,1.5,'100',NaN,Infinity])assert.throws(()=>plan(account(),transfer({amount}),'outgoing',now),{code:'invalid-argument'});
  for(const id of ['__proto__','constructor','prototype','a/b','a.b','',null])assert.throws(()=>plan(account(),transfer({id}),'outgoing',now),{code:'invalid-argument'});
  for(const patch of [{requestId:'not-uuid'},{recipientMode:'fake'},{sourceName:null},{targetName:'x'.repeat(41)}])assert.throws(()=>plan(account(),transfer(patch),'outgoing',now),{code:'invalid-argument'});
  for(const patch of [{sourceGame:'fake'},{sourceGame:'small-mary'},{sourceUid:'a/b'},{sourceRevision:-1},{at:now+1},{targetGame:game,targetUid:'playerA'}])assert.throws(()=>plan(account(),transfer(patch),'outgoing',now),{code:'invalid-argument'});
  assert.throws(()=>plan(account(),transfer(),'debit',now),{code:'invalid-argument'});
  assert.throws(()=>plan(null,transfer(),'outgoing',now),{code:'data-loss'});
});
test('sender requires current revision, settled phase, zero pending winnings and sufficient balance',()=>{
  assert.throws(()=>plan(account(),transfer({sourceRevision:1}),'outgoing',now),{code:'conflict'});
  assert.throws(()=>plan(account(),transfer({amount:501}),'outgoing',now),{code:'failed-precondition'});
  let r=deal(account());assert.throws(()=>plan(r,transfer({sourceRevision:r.revision}),'outgoing',now+2000),{code:'failed-precondition'});
  for(let i=0;i<3;i++)r=planAction(r,command('advance',r.revision,{raise:false}),{now:now+2000+i*1000}).record;
  assert.ok(r.game.win>0);assert.throws(()=>plan(r,transfer({sourceRevision:r.revision}),'outgoing',now+6000),{code:'failed-precondition'});
  r=planAction(r,command('collect',r.revision),{now:now+7000}).record;
  assert.equal(plan(r,transfer({sourceRevision:r.revision}),'outgoing',now+8000).duplicate,false);
});
test('incoming enforces balance cap and outgoing accepts exact upper amount boundary',()=>{
  let r=account();r.game.credits=MAX_CREDITS;
  assert.throws(()=>plan(r,transfer({sourceGame:'small-mary',targetGame:game}),'incoming',now),{code:'out-of-range'});
  r=account();r.game.credits=100000;r.monitor=initializeMonitor(r,now,false);
  assert.equal(plan(r,transfer({amount:100000}),'outgoing',now).record.game.credits,0);
  r.revision=r.game.revision=Number.MAX_SAFE_INTEGER-1;
  assert.throws(()=>plan(r,transfer({sourceRevision:r.revision}),'outgoing',now),{code:'out-of-range'});
});
test('incoming reserves outstanding WIN capacity; exact cap remains collectible and replay-safe',()=>{
  let r=deal(account());
  for(let i=0;i<3;i++)r=planAction(r,command('advance',r.revision,{raise:false}),{now:now+2000+i*1000}).record;
  assert.ok(r.game.win>0);r.game.credits=MAX_CREDITS-r.game.win-100;r.monitor=initializeMonitor(r,now,false);
  const t=transfer({sourceGame:'small-mary',targetGame:game});
  assert.throws(()=>plan(r,{...t,amount:101},'incoming',now+5000),{code:'out-of-range'});
  const received=plan(r,t,'incoming',now+5000);
  assert.equal(received.record.game.credits+received.record.game.win,MAX_CREDITS);
  const collected=planAction(received.record,command('collect',received.record.revision),{now:now+6000}).record;
  assert.equal(collected.game.credits,MAX_CREDITS);assert.equal(collected.game.win,0);
  assert.equal(collected.monitor.sources.unexplained,0);
  const replay=plan(collected,t,'incoming',now+7000);
  assert.equal(replay.duplicate,true);assert.equal(replay.record.game.credits,MAX_CREDITS);
});
test('stale competing transfer fails after a winning account CAS, without mutation',()=>{
  const original=account(),a=transfer(),b=transfer();
  const candidateA=plan(original,a,'outgoing',now),candidateB=plan(original,b,'outgoing',now);
  assert.equal(candidateB.record.game.credits,400);
  const committed=candidateA.record;
  assert.throws(()=>plan(committed,b,'outgoing',now),{code:'conflict'});
  assert.equal(committed.game.credits,400);assert.equal(Object.keys(committed.arcadeTransfers.outgoing).length,1);
});
test('all supported peer games, self cross-game and same-game other player accept 1-point transfers',()=>{
  for(const peer of ['small-mary','golden-poker-5pk',game])for(const direction of ['outgoing','incoming']){
    for(const recipientMode of peer===game?['other']:['self','other']){
      const t=transfer({amount:1,recipientMode,...(direction==='outgoing'?{targetGame:peer}:{sourceGame:peer,targetGame:game})});
      const out=plan(account(),t,direction,now);
      assert.equal(out.record.game.credits,direction==='outgoing'?499:501);
      assert.equal(out.record.monitor.sources.unexplained,0);
    }
  }
});
test('after source game wins a CAS, transfer replan rejects stale debit and incoming replan preserves latest game',()=>{
  const r=account(),t=transfer(),played=deal(r);
  plan(r,t,'outgoing',now); // 丟棄未提交候選；來源遊戲搶先成功。
  assert.throws(()=>plan(played,t,'outgoing',now+2000),{code:'conflict'});
  const incoming=transfer({sourceGame:'small-mary',targetGame:game});
  const obsolete=plan(r,incoming,'incoming',now);
  const rebased=plan(played,incoming,'incoming',now+2000);
  assert.equal(obsolete.record.game.phase,'BET_INIT');
  assert.equal(rebased.record.game.phase,'STAGE_1');assert.deepEqual(rebased.record.game.deck,played.game.deck);
  assert.equal(rebased.record.game.credits,590);assert.equal(rebased.record.monitor.sources.unexplained,0);
});
test('legacy account without monitor starts baseline without refill and preserves terminal game acknowledgements',()=>{
  const r=account();delete r.monitor;r.game.credits=2407150;r.receipts={old:{fingerprint:'old',revision:0}};r.acks={old:0};r.order=['old'];
  const out=plan(r,transfer(),'outgoing',now).record;
  assert.equal(out.monitor.sources.baseline,2407150);assert.equal(out.monitor.sources.legacy,true);
  assert.equal(out.game.credits,2407050);assert.equal(out.game.lastDaily,r.game.lastDaily);
  assert.deepEqual(out.receipts,r.receipts);assert.deepEqual(out.acks,r.acks);assert.deepEqual(out.order,r.order);
  assert.equal(out.monitor.sources.unexplained,0);
});
test('old monitor without transfer fields remains balanced through both transfers and later game actions',()=>{
  let r=account();delete r.monitor.sources.transferIn;delete r.monitor.sources.transferOut;
  r=plan(r,transfer(),'outgoing',now).record;
  r=plan(r,transfer({sourceGame:'small-mary',targetGame:game}),'incoming',now).record;
  r=deal(r);r=planAction(r,command('advance',r.revision,{raise:true}),{now:now+2000}).record;
  assert.equal(r.monitor.sources.unexplained,0);assert.equal(r.monitor.sources.transferIn,100);assert.equal(r.monitor.sources.transferOut,100);
  const p=projections(r,profile);assert.deepEqual(p.map(v=>v.path),['auditEvents/playerA','monitorPlayers/playerA','leaderboard/playerA']);
  assert.ok(p.every(v=>v.value[v.revisionField]===r.revision));
  const json=JSON.stringify(p);for(const key of ['"deck"','"hand"','"arcadeTransfers"','"fingerprint"'])assert.ok(!json.includes(key));
  assert.equal(p[2].value.verified,true);
});
test('bundle exposes only scoped adapter, works without imports, and matches source behavior',()=>{
  execFileSync(process.execPath,['scripts/build-wallet.mjs'],{cwd:new URL('../',import.meta.url)});
  const source=readFileSync(new URL('../server/arcade-wallet-bundle.js',import.meta.url),'utf8');
  assert.ok(!/^import /m.test(source));assert.ok(!/^export /m.test(source));
  const context=vm.createContext({});vm.runInContext(source+'\nglobalThis.adapter=ArcadeWallet7PK;',context);
  assert.deepEqual(Object.keys(context.adapter),['plan','projections','validate']);
  assert.equal(context.freshState,undefined);assert.equal(context.GameError,undefined);
  const r=account(),t=transfer();assert.deepEqual(JSON.parse(JSON.stringify(context.adapter.plan(r,t,'outgoing',now))),JSON.parse(JSON.stringify(plan(r,t,'outgoing',now))));
  assert.equal(validate(r,'outgoing',t,now).duplicate,false);
});
