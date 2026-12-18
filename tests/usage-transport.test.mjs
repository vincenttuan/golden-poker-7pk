import test from 'node:test';
import assert from 'node:assert/strict';
import {CloudGameService} from '../dist/secure-service.js';
import {initializeRecord,safeView} from '../server/game.js';
const tick=()=>new Promise(r=>setImmediate(r));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const base=()=>safeView(initializeRecord(1000));
const usage={schemaVersion:1,status:'ok',windowMs:86400000,limit:1000,count:1000,warning:true,isLowerBound:true,asOf:1000,nextExpiryAt:86401000,warningClearsAt:86401000};
const reply=(command,extra={})=>({ok:true,json:async()=>({ok:true,requestId:command.requestId,state:{...base(),revision:1,credits:490,receipts:{[command.requestId]:1}},usage,...extra})});
function harness({timeout=300,onUsage,fetcher}={}){
 const calls=[],seen=[],s=new CloudGameService({uid:'a',getIdToken:async()=>'synthetic'},{endpoint:'https://example.test',storage:null,timeout,onUsage:v=>{seen.push(v);return onUsage?.(v);},fetcher:(_,options)=>{
   const command=JSON.parse(options.body).command,body=deferred();calls.push({command,body,signal:options.signal});return fetcher?fetcher(command):body.promise;
 }});
 const receipt=(index,revision=index+1)=>s.receive({...base(),revision,credits:500-revision*10,receipts:{[calls[index].command.requestId]:revision}});
 return {s,calls,seen,receipt};
}
test('receipt releases play immediately; original late HTTP delivers usage only and cannot clear newer pending',async()=>{
 const h=harness();const first=h.s.execute('deal',{bet:10,mode:'random'},0);await tick();h.receipt(0);await first;
 assert.equal(h.s.inflight,false);assert.equal(h.calls[0].signal.aborted,false);assert.equal(h.s.pending,null);
 const second=h.s.execute('load',{},1);await tick();const pending=h.s.pending;
 h.calls[0].body.resolve(reply(h.calls[0].command,{state:{...base(),revision:999,credits:99999}}));await tick();
 assert.deepEqual(h.seen,[usage]);assert.equal(h.s.latest.revision,1);assert.equal(h.s.pending,pending);assert.equal(h.calls.length,2);
 h.receipt(1);await second;h.s.dispose();assert.equal(h.s.requests.size,0);
});
test('late older response cannot roll back newer completed game; both metadata callbacks remain available',async()=>{
 const h=harness();let op=h.s.execute('load');await tick();h.receipt(0);await op;
 op=h.s.execute('load',{},1);await tick();h.receipt(1);await op;
 h.calls[1].body.resolve(reply(h.calls[1].command,{usage:{...usage,asOf:2000}}));await tick();
 h.calls[0].body.resolve(reply(h.calls[0].command));await tick();
 assert.equal(h.s.latest.revision,2);assert.equal(h.s.latest.credits,480);assert.equal(h.seen.length,2);assert.equal(h.s.requests.size,0);h.s.dispose();
});
test('original deadline stops background HTTP without extra requests or lost receipt',async()=>{
 const h=harness({timeout:80});const first=h.s.execute('load');await tick();h.receipt(0);await first;
 await wait(100);assert.equal(h.calls[0].signal.aborted,true);assert.equal(h.s.requests.size,0);assert.equal(h.s.pending,null);
 h.calls[0].body.resolve(reply(h.calls[0].command));await tick();assert.equal(h.seen.length,0);assert.equal(h.calls.length,1);h.s.dispose();
});
test('account disposal cancels all background requests and suppresses late account notices',async()=>{
 const h=harness();for(let i=0;i<2;i++){const op=h.s.execute('load',{},i);await tick();h.receipt(i);await op;}
 h.s.dispose();assert.equal(h.s.requests.size,0);
 for(const call of h.calls){assert.equal(call.signal.aborted,true);call.body.resolve(reply(call.command));}await tick();assert.deepEqual(h.seen,[]);
});
test('usage on success or error is advisory; callback failures never fail successful game or enable a breaker',async()=>{
 for(const onUsage of [()=>{throw Error('UI broke');},()=>Promise.reject(Error('storage broke'))]){
   const h=harness({onUsage,fetcher:c=>reply(c)});assert.equal((await h.s.execute('load')).credits,490);assert.equal(h.s.quota.remainingMs(),0);assert.equal(h.s.pending,null);await tick();h.s.dispose();
 }
 const h=harness({fetcher:c=>reply(c,{ok:false,error:{code:'conflict',message:'Refresh'}})});
 await assert.rejects(h.s.execute('load'),{code:'conflict'});assert.deepEqual(h.seen,[usage]);assert.equal(h.s.pending,null);h.s.dispose();
});
test('late HTTP game errors cannot turn an authoritative receipt into failure or disturb next action',async()=>{
 const h=harness();const op=h.s.execute('load');await tick();h.receipt(0);await op;
 h.calls[0].body.resolve(reply(h.calls[0].command,{ok:false,error:{code:'conflict'},usage:{schemaVersion:1,status:'unavailable'}}));await tick();
 assert.equal(h.s.latest.revision,1);assert.equal(h.s.pending,null);assert.equal(h.seen[0].status,'unavailable');h.s.dispose();
});
