import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {openControlLink} from '../dist/tv-preview/connection.js';
function fixture(extra={}){
  let peer,channel,clock;const statuses=[],messages=[],failures=[];
  class FakePeer extends EventEmitter{
    constructor(id,options){super();peer=this;this.options=options;}
    connect(){channel=new EventEmitter();channel.open=false;channel.send=m=>messages.push(m);channel.close=()=>{channel.open=false;channel.emit('close');};return channel;}
    destroy(){this.destroyed=true;this.emit('disconnected');}
  }
  const link=openControlLink({PeerCtor:FakePeer,room:'room',hello:{type:'hello'},config:async()=>({iceServers:[]}),
    onStatus:s=>statuses.push(s),onMessage:m=>messages.push(m),onFailure:e=>failures.push(e),
    setTimer:fn=>{clock=fn;return 1;},clearTimer:()=>{clock=null;},...extra});
  return {link,statuses,messages,failures,get peer(){return peer;},get channel(){return channel;},expire(){clock?.();},get timed(){return !!clock;}};
}
test('connection timeout releases button state via one failure and destroys stale link',async()=>{
  const f=fixture();await f.link.start();f.peer.emit('open');f.expire();
  assert.equal(f.failures.length,1);assert.match(f.failures[0],/雲端/);assert.ok(f.peer.destroyed);assert.equal(f.timed,false);
  f.channel.emit('data',{type:'accepted'});assert.equal(f.messages.length,0);assert.equal(f.link.open,false);
});
test('cancel during async configuration cannot create a late peer',async()=>{
  let resolve;const f=fixture({config:()=>new Promise(r=>resolve=r)});const started=f.link.start();f.link.close();resolve({});await started;
  assert.equal(f.peer,undefined);assert.equal(f.failures.length,0);assert.equal(f.timed,false);
});
test('handshake progress and acceptance cancel deadline; later close reports once',async()=>{
  const f=fixture();await f.link.start();f.peer.emit('open');f.channel.open=true;f.channel.emit('open');
  assert.deepEqual(f.messages[0],{type:'hello'});assert.ok(f.statuses.some(s=>s.includes('雲端')));
  f.channel.emit('data',{type:'accepted'});assert.equal(f.timed,false);assert.equal(f.link.open,true);
  f.channel.close();f.peer.emit('error',{type:'network'});assert.equal(f.failures.length,1);
});
test('unsupported WebRTC and signaling errors never leave an attempt pending',async()=>{
  const f=fixture();await f.link.start();f.peer.emit('error',{type:'peer-unavailable'});
  assert.match(f.failures[0],/更新配對碼/);assert.equal(f.timed,false);assert.ok(f.peer.destroyed);
  const g=fixture({PeerCtor:class{constructor(){throw Error('unsupported');}}});await g.link.start();assert.match(g.failures[0],/瀏覽器/);assert.equal(g.timed,false);
});
