import test from 'node:test';import assert from 'node:assert/strict';
import {CloudGameService} from '../dist/secure-service.js';
import {createQuotaGuard,QUOTA_STORAGE_KEY} from '../dist/arcade-quota.js';
import {initializeRecord,safeView} from '../server/game.js';
const quota={code:'resource-exhausted',reason:'google-urlfetch-daily',scope:'owner',retryAfterMs:300000,message:'Temporarily paused'};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const storage=()=>{const values=new Map();return {values,getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};};
const base=()=>safeView(initializeRecord(1000));
const committed=command=>({...base(),revision:1,credits:490,receipts:{[command.requestId]:1}});
const reply=body=>({ok:true,json:async()=>body});
function harness({fetcher,getIdToken,api}={}){
 const shared=storage(),pending=storage(),time={value:1000},calls=[],tokens=[];
 const guard=createQuotaGuard({storage:shared,now:()=>time.value});
 const s=new CloudGameService({uid:'alice',getIdToken:async()=>{tokens.push(1);return getIdToken?getIdToken():'private-test-token';}},{endpoint:'https://example.test/7pk',api,storage:pending,quotaGuard:guard,fetcher:async(_,options)=>{const command=JSON.parse(options.body).command;calls.push(command);return fetcher(command);}});
 return {s,shared,pending,time,guard,calls,tokens};
}
test('quota metadata survives transport, exact pending command survives cooldown and only manual retry sends it',async()=>{
 let attempts=0;const h=harness({fetcher:command=>++attempts===1?reply({ok:false,error:quota}):reply({ok:true,requestId:command.requestId,state:committed(command)})});
 await assert.rejects(h.s.execute('deal',{bet:10,mode:'formula'},0),e=>e.code===quota.code&&e.reason===quota.reason&&e.scope==='owner'&&e.retryAfterMs===300000);
 const pending=h.s.pending;assert.ok(pending);assert.equal(h.pending.values.size,1);
 await assert.rejects(h.s.execute('guess',{choice:'big'},0),{code:'resource-exhausted'});assert.equal(h.calls.length,1);assert.equal(h.tokens.length,1);assert.equal(h.s.pending,pending);
 h.time.value+=300001;await tick();assert.equal(h.calls.length,1,'no auto POST at expiry');
 assert.equal((await h.s.execute('load',{},0)).credits,490);assert.deepEqual(h.calls,[pending,pending]);assert.equal(h.s.pending,null);assert.equal(h.pending.values.size,0);
 assert.doesNotMatch(h.shared.getItem(QUOTA_STORAGE_KEY),/alice|requestId|private-test-token|credits/);h.s.dispose();
});
test('another game shares owner cooldown and a newly blocked click creates no pending debit',async()=>{
 const h=harness({fetcher:()=>assert.fail('quota must prevent POST')});
 const otherGame=createQuotaGuard({storage:h.shared,now:()=>h.time.value});otherGame.observe(quota);
 await assert.rejects(h.s.execute('deal',{bet:10,mode:'formula'},0),{code:'resource-exhausted'});
 assert.equal(h.tokens.length,0);assert.equal(h.calls.length,0);assert.equal(h.s.pending,null);h.s.dispose();
});
test('quota arriving while token refresh waits is rechecked before sending',async()=>{
 let resolveToken;const h=harness({getIdToken:()=>new Promise(resolve=>{resolveToken=resolve;}),fetcher:()=>assert.fail('must not send')});
 const operation=h.s.execute('deal',{bet:10,mode:'formula'},0);await tick();const pending=h.s.pending;
 createQuotaGuard({storage:h.shared,now:()=>h.time.value}).observe(quota);resolveToken('private-test-token');
 await assert.rejects(operation,{reason:'google-urlfetch-daily'});assert.equal(h.calls.length,0);assert.equal(h.s.pending,pending);h.s.dispose();
});
test('committed success plus quota keeps successful state, clears only confirmed pending and blocks later POST',async()=>{
 const h=harness({fetcher:command=>reply({ok:true,requestId:command.requestId,state:committed(command),quota})});
 const state=await h.s.execute('deal',{bet:10,mode:'formula'},0);
 assert.equal(state.credits,490);assert.equal(h.s.pending,null);assert.equal(h.guard.remainingMs(),300000);
 await assert.rejects(h.s.execute('advance',{raise:false},1),{reason:'google-urlfetch-daily'});assert.equal(h.calls.length,1);assert.equal(h.s.pending,null);h.s.dispose();
});
test('known authoritative realtime receipt resolves uncertainty and load even during owner cooldown',async()=>{
 const observers=new Map(),api={ref:(_,path)=>path,onValue:(path,next)=>{observers.set(path,next);queueMicrotask(()=>next({val:()=>path==='serviceStatus'?{gameEnabled:true,apiUrl:'https://script.google.com/macros/s/test/exec'}:path==='.info/connected'?true:base()}));return ()=>observers.delete(path);}};
 const h=harness({api,fetcher:()=>reply({ok:false,error:quota})});
 await assert.rejects(h.s.execute('deal',{bet:10,mode:'formula'},0),{reason:'google-urlfetch-daily'});
 observers.get('accounts/alice/public')({val:()=>committed(h.s.pending)});
 assert.equal(h.s.pending,null);assert.equal((await h.s.load()).credits,490);assert.equal(h.calls.length,1);h.s.dispose();
});
test('generic resource exhaustion and throttling do not propagate owner backoff',async()=>{
 const h=harness({fetcher:()=>reply({ok:false,error:{code:'resource-exhausted',reason:'project-budget',scope:'project',retryAfterMs:300000}})});
 await assert.rejects(h.s.execute('deal',{bet:10,mode:'formula'},0),{code:'resource-exhausted'});
 assert.equal(h.guard.remainingMs(),0);assert.equal(h.shared.values.size,0);assert.ok(h.s.pending);h.s.dispose();
});
