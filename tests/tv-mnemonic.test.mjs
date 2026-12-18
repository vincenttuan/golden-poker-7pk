import test from 'node:test';
import assert from 'node:assert/strict';
import {createTVMnemonic,createRemoteMnemonic} from '../dist/tv-preview/tv-mnemonic.js';
const element=()=>({hidden:false,disabled:false,textContent:'',setAttribute(k,v){this[k]=v;},classList:{toggle(){}}});
function setup(){
  const button=element(),panel=element(),states=[];
  const tv=createTVMnemonic({button,panel,header:element(),onState:s=>states.push(s)});
  return {button,panel,states,tv};
}
test('TV only allows mnemonic in formula mode, repeated remote commands are idempotent',()=>{
  const {tv,button,panel}=setup();tv.set(true);assert.equal(panel.hidden,true);
  tv.update('formula');assert.equal(button.hidden,false);tv.set(true);tv.set(true);assert.equal(panel.hidden,false);
  tv.update('formula');assert.equal(panel.hidden,false);button.onclick();assert.equal(panel.hidden,true);
  tv.set(true);tv.update('random');assert.equal(panel.hidden,true);assert.equal(button.hidden,true);
  tv.set(true);assert.equal(panel.hidden,true);tv.update('formula');assert.equal(panel.hidden,true);
  tv.set(true);tv.update(null);assert.equal(panel.hidden,true);
});
test('phone waits for TV acknowledgement, both local TV changes and remote changes stay in sync',()=>{
  const {tv,panel,button:tvButton}=setup(),button=element(),status=element(),requests=[];
  const phone=createRemoteMnemonic({button,status,send:m=>{requests.push(m);return true;},schedule:()=>1,cancel:()=>{}});
  phone.update({mode:'formula',connected:true});assert.equal(button.disabled,true);
  tv.update('formula');phone.receive(tv.state());button.onclick();assert.equal(panel.hidden,true);assert.equal(button.disabled,true);
  assert.deepEqual(requests,[{type:'mnemonic',enabled:true}]);tv.set(requests[0].enabled);phone.receive(tv.state());
  assert.equal(panel.hidden,false);assert.equal(button.textContent,'隱藏電視口訣');assert.equal(button.disabled,false);
  tvButton.onclick();phone.receive(tv.state());assert.equal(button.textContent,'顯示電視口訣');
  phone.update({mode:'random',connected:true});tv.update('random');phone.receive(tv.state());assert.equal(button.hidden,true);
  phone.update({mode:'formula',connected:false});phone.receive({available:true,visible:true});assert.equal(button.disabled,true);
});
test('lost reply unlocks retry without reporting a successful display change; reconnect recovers TV state',()=>{
  const button=element(),status=element();let timeout;
  const phone=createRemoteMnemonic({button,status,send:()=>true,schedule:fn=>{timeout=fn;return 1;},cancel:()=>{}});
  phone.update({mode:'formula',connected:true});phone.receive({available:true,visible:false});button.onclick();timeout();
  assert.equal(button.disabled,false);assert.equal(button['aria-pressed'],'false');assert.match(status.textContent,/尚未收到/);
  phone.update({mode:'formula',connected:false});phone.update({mode:'formula',connected:true});assert.equal(button.disabled,true);
  phone.receive({available:true,visible:true});assert.equal(button.disabled,false);assert.equal(button['aria-pressed'],'true');
});
