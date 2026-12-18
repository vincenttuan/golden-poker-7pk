import test from 'node:test';
import assert from 'node:assert/strict';
import {CloudGameService} from '../dist/secure-service.js';
import {initializeRecord,safeView} from '../server/game.js';

const base=()=>safeView(initializeRecord(1000));
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};};
function harness({initial=base(),timeout=1000,fetcher,user={uid:'test',getIdToken:async()=>'test-token'},connect=true}={}){
 const callbacks=new Map(),errors=new Map();let subscriptions=0;const calls=[];
 const api={ref:(_,path)=>path,onValue(path,next,error){subscriptions++;callbacks.set(path,next);errors.set(path,error);return ()=>{callbacks.delete(path);errors.delete(path);};}};
 const service=new CloudGameService(user,{api,db:{},storage:storage(),timeout,fetcher:async(url,options)=>{
   const call={command:JSON.parse(options.body).command,signal:options.signal};calls.push(call);
   return fetcher?fetcher(call):new Promise(()=>{});
 }});
 const emit=(path,value)=>callbacks.get(path)?.({val:()=>value});
 const initialize=()=>{emit('accounts/test/public',initial);emit('serviceStatus',{gameEnabled:true,apiUrl:'https://script.google.com/macros/s/test/exec'});emit('.info/connected',true);};
 if(connect)initialize();
 return {service,calls,emit,initialize,errors,callbacks,get subscriptions(){return subscriptions;}};
}
const response=(command,state)=>({ok:true,json:async()=>({ok:true,requestId:command.requestId,state})});
const committed=(command,revision=1)=>({...base(),revision,credits:490,receipts:{[command.requestId]:revision}});

test('existing RTDB save loads without token refresh or Apps Script POST',async()=>{
 const h=harness({user:{uid:'test',getIdToken:()=>assert.fail('unnecessary token refresh')}});
 assert.equal((await h.service.load()).credits,500);assert.equal(h.calls.length,0);h.service.dispose();
});
test('new account still uses authoritative backend initialization',async()=>{
 const h=harness({initial:null,fetcher:async({command})=>response(command,base())});
 assert.equal((await h.service.load()).credits,500);assert.equal(h.calls[0].command.action,'load');h.service.dispose();
});
test('exact realtime receipt completes while HTTP is still stalled; unrelated revisions do not',async()=>{
 const h=harness();let finished=false;const result=h.service.execute('deal',{bet:10,mode:'formula'},0).then(v=>{finished=true;return v;});await tick();
 h.emit('accounts/test/public',{...base(),revision:1});await tick();assert.equal(finished,false);
 h.emit('accounts/test/public',committed(h.calls[0].command));assert.equal((await result).credits,490);
 assert.equal(h.service.pending,null);assert.equal(h.calls[0].signal.aborted,false,'original HTTP remains bounded by its deadline for usage metadata');h.service.dispose();assert.equal(h.calls[0].signal.aborted,true);
});
test('old HTTP response after realtime success cannot clear the next pending command',async()=>{
 const old=defer();let calls=0;const h=harness({fetcher:()=>++calls===1?old.promise:new Promise(()=>{})});
 const first=h.service.execute('deal',{bet:10,mode:'formula'},0);await tick();
 h.emit('accounts/test/public',committed(h.calls[0].command));await first;
 const second=h.service.execute('advance',{raise:false},1);await tick();const pending=h.service.pending;
 old.resolve(response(h.calls[0].command,{...base(),revision:50,credits:999}));await tick();
 assert.equal(h.service.pending,pending);assert.equal(h.service.latest.revision,1);
 h.service.dispose();await assert.rejects(second,{code:'cancelled'});
});
test('initial subscription timeout is bounded and recovers on the same service',async()=>{
 const h=harness({connect:false,timeout:20});await assert.rejects(h.service.load(),{code:'deadline-exceeded'});
 assert.equal(h.service.inflight,false);assert.equal(h.service.pending,null);h.initialize();
 assert.equal((await h.service.load()).credits,500);assert.equal(h.calls.length,0);h.service.dispose();
});
test('cancelled Firebase subscription is rebuilt on retry, never permanently rejected',async()=>{
 const h=harness({connect:false,timeout:500});const first=h.service.load();
 h.errors.get('serviceStatus')(Object.assign(new Error('permission denied'),{code:'PERMISSION_DENIED'}));
 await assert.rejects(first,/permission denied/);const again=h.service.load();h.initialize();
 assert.equal((await again).credits,500);assert.equal(h.subscriptions,6);h.service.dispose();
});
for(const stage of ['token','fetch','body'])test(`whole-operation timeout covers stalled ${stage} and late completion cannot mutate state`,async()=>{
 const stall=defer();const h=harness({timeout:20,user:{uid:'test',getIdToken:()=>stage==='token'?stall.promise:Promise.resolve('token')},fetcher:({command})=>stage==='fetch'?stall.promise:Promise.resolve({ok:true,json:()=>stall.promise})});
 await assert.rejects(h.service.execute('deal',{bet:10,mode:'random'},0),{code:'deadline-exceeded'});
 const pending=h.service.pending;assert.ok(pending);assert.equal(h.service.inflight,false);
 stall.resolve(stage==='token'?'token':stage==='fetch'?response(pending,committed(pending)):({ok:true,requestId:pending.requestId,state:committed(pending)}));await tick();
 assert.equal(h.service.latest.revision,0);assert.equal(h.service.pending,pending);
 if(stage==='token')assert.equal(h.calls.length,0);h.service.dispose();
});
test('uncertain result retries the identical persisted command and completes only once',async()=>{
 let attempts=0;const h=harness({timeout:20,fetcher:async({command})=>{if(++attempts===1)return new Promise(()=>{});return response(command,committed(command));}});
 await assert.rejects(h.service.execute('deal',{bet:10,mode:'formula'},0),{code:'deadline-exceeded'});
 const pending=h.service.pending;const result=await h.service.execute('load',{},0);
 assert.deepEqual(h.calls.map(c=>c.command),[pending,pending]);assert.equal(result.credits,490);assert.equal(h.service.pending,null);h.service.dispose();
});
test('offline cached state cannot submit a command; reconnect resumes without recreating account',async()=>{
 const h=harness({timeout:20});h.emit('.info/connected',false);
 await assert.rejects(h.service.execute('deal',{bet:10,mode:'formula'},0),{code:'deadline-exceeded'});
 assert.equal(h.calls.length,0);assert.equal(h.service.pending,null);h.emit('.info/connected',true);
 assert.equal((await h.service.load()).revision,0);assert.equal(h.calls.length,0);h.service.dispose();
});
test('late realtime commit after timeout clears uncertainty without sending another command',async()=>{
 const h=harness({timeout:20});await assert.rejects(h.service.execute('deal',{bet:10,mode:'formula'},0),{code:'deadline-exceeded'});
 const command=h.service.pending;h.emit('accounts/test/public',committed(command));
 assert.equal(h.service.pending,null);assert.equal((await h.service.load()).credits,490);assert.equal(h.calls.length,1);h.service.dispose();
});
test('dispose cancels initialization, removes all listeners and prevents account crossover',async()=>{
 const h=harness({connect:false});const result=h.service.load();h.service.dispose();
 await assert.rejects(result,{code:'cancelled'});assert.equal(h.callbacks.size,0);assert.equal(h.service.readyWaiters.size,0);assert.equal(h.calls.length,0);
});
test('concurrent commands are rejected even before Firebase initialization',async()=>{
 const h=harness({connect:false});const first=h.service.load();await assert.rejects(h.service.load(),{code:'busy'});
 h.initialize();await first;h.service.dispose();
});
