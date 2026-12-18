import test from 'node:test';import assert from 'node:assert/strict';
import {createRelayOutbox,relayMessages} from '../dist/tv/relay-outbox.js';
import {createCloudStatus} from '../dist/tv/cloud-status.js';
import {RelayPeer} from '../dist/tv/relay.js';
const tick=()=>new Promise(r=>setImmediate(r));
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
test('five same-turn UI messages use one relay write instead of five sequential round trips, with original ordering',async()=>{
 const writes=[],messages=[{type:'effect',cue:'button'},{type:'cloud-status',status:'checking'},{type:'cloud-status',status:'checking'},{type:'frame',seq:3,view:{credits:490}},{type:'cloud-status',status:'ready'}];
 const box=createRelayOutbox({canBatch:()=>true,write:async p=>writes.push(p)});for(const m of messages)box.send(m);await box.flush();
 assert.equal(writes.length,1);assert.deepEqual(relayMessages(writes[0]),messages);
 const legacy=[];const old=createRelayOutbox({canBatch:()=>false,write:async p=>legacy.push(p)});for(const m of messages)old.send(m);await old.flush();assert.equal(legacy.length,5);assert.deepEqual(legacy.flatMap(relayMessages),messages);
});
test('messages arriving during a slow write are combined without losing the newest frame or reversing order',async()=>{
 const first=defer(),writes=[];const box=createRelayOutbox({canBatch:()=>true,write:async p=>{writes.push(p);if(writes.length===1)await first.promise;}});
 box.send({type:'effect',cue:'button'});await tick();for(let seq=1;seq<=4;seq++)box.send({type:'frame',seq});let done=false;const flush=box.flush().then(()=>done=true);await tick();assert.equal(done,false);
 first.resolve();await flush;assert.equal(writes.length,2);assert.deepEqual(writes.flatMap(relayMessages).filter(m=>m.type==='frame').map(m=>m.seq),[1,2,3,4]);
});
test('relay batches respect database size limit and fail without retrying unknown writes',async()=>{
 const writes=[];const box=createRelayOutbox({canBatch:()=>true,write:async p=>writes.push(p)});
 for(let i=0;i<12;i++)box.send({type:'frame',seq:i,text:'x'.repeat(1000)});await box.flush();assert.ok(writes.every(s=>s.length<=4096));assert.equal(writes.flatMap(relayMessages).length,12);
 let failures=0,calls=0;const broken=createRelayOutbox({canBatch:()=>true,onError:()=>failures++,write:async()=>{calls++;throw Error('offline');}});broken.send({type:'frame'});await broken.flush();assert.equal(failures,1);assert.equal(calls,1);
 assert.throws(()=>box.send({text:'x'.repeat(4096)}));assert.throws(()=>relayMessages('{"type":"relay-batch","messages":[{"type":"relay-batch"}]}'));
});
function statusHarness(){let next=0;const timers=new Map(),sent=[];const c=createCloudStatus({send:m=>{sent.push(m);return true;},schedule:fn=>{timers.set(++next,fn);return next;},cancel:id=>timers.delete(id)});return {c,sent,timers,expire(){const jobs=[...timers.values()];timers.clear();jobs.forEach(f=>f());}};}
test('fast cloud action sends only its frame, no repeated checking/ready notifications',()=>{
 const h=statusHarness();h.c.update('ready',{frame:true});h.c.update('checking',{hasBoard:true});h.c.update('checking',{hasBoard:true});assert.equal(h.timers.size,1);h.c.update('ready',{frame:true});h.expire();assert.deepEqual(h.sent,[]);
});
test('long waits show one delayed notice; failures show immediately; frame clears status and reconnect resets it',()=>{
 const h=statusHarness();h.c.update('checking',{hasBoard:true});h.expire();h.c.update('checking',{hasBoard:true});h.expire();assert.deepEqual(h.sent.map(m=>m.status),['checking']);h.c.update('uncertain');h.c.update('uncertain');assert.deepEqual(h.sent.map(m=>m.status),['checking','uncertain']);
 h.c.update('ready',{frame:true});h.c.reset();h.c.update('checking',{hasBoard:false});assert.equal(h.sent.at(-1).status,'checking');h.c.update('checking',{hasBoard:true});h.c.reset();h.expire();assert.equal(h.sent.length,3);
});
test('actual relay peers negotiate batching after hello, deliver each frame and return acknowledgements',async()=>{
 const values=new Map(),listeners=new Map(),writes=[];const snapshot=v=>({val:()=>v,exists:()=>v!==undefined});
 const db={ref:(_,p)=>p,serverTimestamp:()=>1000,onDisconnect:()=>({remove:async()=>{},cancel:async()=>{}}),get:async p=>snapshot(values.get(p)),remove:async p=>values.delete(p),runTransaction:async(p,fn)=>{const v=fn(values.get(p)??null);if(v!==undefined)values.set(p,v);return {committed:v!==undefined,snapshot:snapshot(values.get(p))};},set:async(p,v)=>{const existed=values.has(p);values.set(p,v);if(p.includes('/slot'))writes.push(v);for(const item of listeners.get(p.slice(0,p.lastIndexOf('/')))||[])if(item.kind===(existed?'changed':'added'))item.fn(snapshot(v));}};
 for(const [method,kind] of [['onChildAdded','added'],['onChildChanged','changed']])db[method]=(p,fn)=>{const item={kind,fn};listeners.set(p,[...(listeners.get(p)||[]),item]);return ()=>listeners.set(p,(listeners.get(p)||[]).filter(v=>v!==item));};
 const ticket={room:'a'.repeat(32),key:'b'.repeat(64),hardExpires:9999999};const runtimeFactory=uid=>async()=>({db,s:{},uid});
 const tv=new RelayPeer('tv',{config:{ticket},runtimeFactory:runtimeFactory('tv')});const received=[],acks=[];
 tv.on('connection',c=>c.on('data',m=>{if(m.type==='hello')c.send({type:'accepted',relayBatch:true});else{received.push(m);if(m.type==='frame')c.send({type:'ack',seq:m.seq});}}));
 await new Promise(resolve=>tv.on('open',resolve));const phone=new RelayPeer(undefined,{config:{ticket},runtimeFactory:runtimeFactory('phone')});await new Promise(resolve=>phone.on('open',resolve));const channel=phone.connect();const accepted=defer();
 channel.on('open',()=>channel.send({type:'hello',relayBatch:true}));channel.on('data',m=>m.type==='accepted'?accepted.resolve():acks.push(m));await accepted.promise;
 channel.send({type:'effect',cue:'button'});channel.send({type:'frame',seq:7});await channel.flush();await tick();
 assert.deepEqual(received,[{type:'effect',cue:'button'},{type:'frame',seq:7}]);assert.deepEqual(acks,[{type:'ack',seq:7}]);assert.ok(writes.some(v=>JSON.parse(v.payload).type==='relay-batch'));tv.destroy();phone.destroy();
});
