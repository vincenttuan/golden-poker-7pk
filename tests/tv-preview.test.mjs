import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {TTL,ROOM_TTL,ticketURL,parseTicket,canJoin,validFrame,shouldRotatePairing} from '../dist/tv-preview/protocol.js';
import {initial,act,view,restore,canStart,cue,demonstration} from '../dist/tv-preview/model.js';
const now=1800000000000,base='https://vincenttuan.github.io/golden-poker-7pk/tv-preview/tv.html';
const room={room:'a'.repeat(32),key:'b'.repeat(64),code:'001234',expires:now+TTL,hardExpires:now+ROOM_TTL};
const hello={type:'hello',version:1,key:room.key,controller:'c'.repeat(32),resume:'d'.repeat(64)};
test('expired QR rotates only while unpaired and ready; never resets an active controller',()=>{
 assert.equal(shouldRotatePairing(room,null,true,room.expires-1),false);
 assert.equal(shouldRotatePairing(room,null,true,room.expires),true);
 assert.equal(shouldRotatePairing(room,null,false,room.expires+1),false);
 assert.equal(shouldRotatePairing(room,{controller:'active'},true,room.expires+1),false);
});
test('preview QR ticket round-trips without credentials in query; rejects expiry and foreign destinations',()=>{
 const u=ticketURL(room,base),t=parseTicket(u,base,now);assert.equal(t.code,'001234');assert.equal(new URL(u).search,'?openExternalBrowser=1');
 for(const bad of [u.replace('https:','http:'),u.replace('vincenttuan.github.io','evil.example'),u.replace('tv_control.html','index.html'),u+'&key=x',u+'&redirect=x',u.replace('#','?token=secret#'),u.replace('https://','https://name:pass@')])assert.throws(()=>parseTicket(bad,base,now));
 assert.throws(()=>parseTicket(u,base,now+TTL));assert.throws(()=>parseTicket(u,base,now-TTL));
});
test('pairing secret expires; only exact controller resume proof can reconnect after consuming it',()=>{
 assert.equal(canJoin(hello,room,null,now),true);assert.equal(canJoin({...hello,key:'e'.repeat(64)},room,null,now),false);
 assert.equal(canJoin(hello,room,null,room.expires),false);
 const holder={controller:hello.controller,resume:hello.resume};
 assert.equal(canJoin(hello,{...room,key:''},holder,room.expires+100),true);
 assert.equal(canJoin({...hello,controller:'e'.repeat(32)},room,holder,now),false);
 assert.equal(canJoin({...hello,resume:'f'.repeat(64)},room,holder,now),false);
 assert.equal(canJoin(hello,room,holder,room.hardExpires),false);
});
test('display frame never includes private deck and keeps hidden second card concealed',()=>{
 const s=demonstration(),v=view(s);assert.equal(v.hand.length,5);assert.equal(v.hand[1],null);assert.ok(!('deck'in v));
 assert.equal(validFrame({type:'frame',seq:v.revision,view:v}),true);
 for(const patch of [{deck:[0,1]},{credits:-1},{phase:'EVIL'},{hand:[0,1,2,3,4]},{hand:[0,null,0,3,4]},{preview:false},{revision:999}])assert.equal(validFrame({type:'frame',seq:v.revision,view:{...v,...patch}}),false);
});
test('test play debits only local state, completes stages and preserves independent initial 500',()=>{
 let s=initial();assert.equal(s.credits,500);assert.ok(canStart(s));
 s=act(s,'deal',{bet:10,mode:'formula'},{deck:Array.from({length:54},(_,i)=>i),formula:1});
 assert.equal(s.credits,490);assert.equal(s.hand.length,3);assert.ok(!canStart(s));assert.throws(()=>act(s,'deal',{bet:10}));
 for(const count of [5,6,7]){s=act(s,'advance',{raise:true});assert.equal(s.hand.length,count);assert.equal(new Set([...s.hand,...s.deck]).size,54);}
 assert.equal(s.credits,460);assert.equal(s.totalBet,40);assert.equal(s.phase,'SHOWDOWN');assert.equal(initial().credits,500);
 assert.equal(validFrame({type:'frame',seq:s.revision,view:view(s)}),true);assert.equal(restore(s),s);
 assert.throws(()=>act(s,'daily'));assert.throws(()=>restore({...s,credits:-1}));
});
test('outcome feedback distinguishes loss, win, tie and collected score',()=>{
 const s={phase:'STAGE_3'};assert.equal(cue(s,{phase:'SHOWDOWN',win:0},'advance'),'lose');assert.equal(cue(s,{phase:'SHOWDOWN',win:20},'advance'),'win');
 assert.equal(cue(s,{doubleOutcome:'tie'},'guess'),'tie');assert.equal(cue(s,{},'collect'),'collect');
});
test('bundled QR producer and scanner interoperate at actual ticket length',()=>{
 const qrContext={};vm.runInNewContext(readFileSync(new URL('../dist/tv-preview/vendor/qrcode.js',import.meta.url),'utf8'),qrContext);
 const scanContext={};vm.runInNewContext(readFileSync(new URL('../dist/tv-preview/vendor/jsQR.js',import.meta.url),'utf8'),scanContext);
 const text=ticketURL(room,base),qr=qrContext.qrcode(0,'M');qr.addData(text);qr.make();const scale=4,pad=4,size=(qr.getModuleCount()+pad*2)*scale,rgba=new Uint8ClampedArray(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const row=Math.floor(y/scale)-pad,col=Math.floor(x/scale)-pad,dark=row>=0&&col>=0&&row<qr.getModuleCount()&&col<qr.getModuleCount()&&qr.isDark(row,col),offset=(y*size+x)*4;rgba[offset]=rgba[offset+1]=rgba[offset+2]=dark?0:255;rgba[offset+3]=255;}
 assert.equal(scanContext.jsQR(rgba,size,size).data,text);
});
test('preview entrypoints are unlisted/noindex and cannot import production game service',()=>{
 for(const name of ['tv.html','tv_control.html']){const html=readFileSync(new URL('../dist/tv-preview/'+name,import.meta.url),'utf8');assert.match(html,/noindex,nofollow/);assert.match(html,/不.*正式積分|不會扣正式積分/);}
 for(const name of ['control.js','tv.js','model.js']){const js=readFileSync(new URL('../dist/tv-preview/'+name,import.meta.url),'utf8');assert.doesNotMatch(js,/secure-service|firebase-database|script\.google\.com|accounts\//);}
 assert.doesNotMatch(readFileSync(new URL('../dist/index.html',import.meta.url),'utf8'),/tv-preview/);
 assert.doesNotMatch(readFileSync(new URL('../dist/game-links.js',import.meta.url),'utf8'),/tv-preview/);
});
