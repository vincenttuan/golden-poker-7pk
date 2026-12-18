import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

function harness(){
  const timers=new Map(),listeners={},notes=[];let next=1;
  class AudioContext{
    state='suspended';currentTime=0;destination={};
    async resume(){this.state='running';}
    createOscillator(){const note={};notes.push(note);return {frequency:{setValueAtTime:f=>note.frequency=f},connect(){},disconnect(){},start(){},stop(){note.stopped=true;}};}
    createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
  }
  const document={hidden:false,addEventListener:(event,fn)=>listeners[event]=fn};
  const context={window:{AudioContext},document,navigator:{},localStorage:{getItem:()=>null,setItem(){}},setInterval:(fn,ms)=>{const id=next++;timers.set(id,{fn,ms});return id;},clearInterval:id=>timers.delete(id)};
  vm.createContext(context);vm.runInContext(readFileSync(new URL('../dist/tv-preview/feedback.js',import.meta.url),'utf8').replace('export class Feedback','this.Feedback=class Feedback'),context);
  return {Feedback:context.Feedback,timers,notes,document,listeners};
}

test('phone never generates background music, even after unlock and music toggle; effects still work',async()=>{
  const h=harness(),f=new h.Feedback({music:false});f.setActive(true);await f.unlock();
  f.save({music:true});assert.equal(h.timers.size,0);assert.equal(h.notes.length,0);
  f.play('up');assert.equal(h.notes.length,2);
  f.setActive(false);f.play('up');assert.equal(h.notes.length,2);
});

test('TV waits for audio unlock, uses upbeat tempo, honors mute and disconnect without duplicate loops',async()=>{
  const h=harness(),f=new h.Feedback({haptics:false});f.setActive(true);assert.equal(h.timers.size,0);
  await f.unlock();assert.equal(h.timers.size,1);assert.ok(h.notes.length>0);
  assert.ok(Math.abs([...h.timers.values()][0].ms-60000/124/2)<.01);
  f.setActive(true);assert.equal(h.timers.size,1);
  const tick=[...h.timers.values()][0].fn;for(let i=0;i<64;i++)tick();
  assert.ok(h.notes.every(n=>Number.isFinite(n.frequency)&&n.frequency>0));
  f.save({music:false});assert.equal(h.timers.size,0);assert.ok(h.notes.every(n=>n.stopped));
  f.save({music:true});assert.equal(h.timers.size,1);
  h.document.hidden=true;h.listeners.visibilitychange();assert.equal(h.timers.size,0);
  h.document.hidden=false;h.listeners.visibilitychange();assert.equal(h.timers.size,1);
  f.setActive(false);assert.equal(h.timers.size,0);
});
