import test from 'node:test';import assert from 'node:assert/strict';
import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {ticketURL,parseTicket,TTL} from '../dist/tv-preview/protocol.js';
import {capturePairingEntry} from '../dist/tv-preview/pairing-entry.js';
import {externalBrowserUrl,chromeBrowserUrl,openChromeFromLine,mountLineHandoff} from '../dist/tv-preview/line-handoff.js';
const now=1800000000000,base='https://vincenttuan.github.io/golden-poker-7pk/tv-preview/tv.html';
const ticket={room:'a'.repeat(32),key:'b'.repeat(64),code:'001234',expires:now+TTL},link=ticketURL(ticket,base);
test('TV QR opens any web browser and asks LINE to open externally without putting secret in query',()=>{
 const u=new URL(link);assert.equal(u.search,'?openExternalBrowser=1');assert.ok(!u.search.includes(ticket.key));assert.deepEqual(parseTicket(link,base,now),ticket);
 for(const ua of ['Android Line/15','iPhone Line/15']){
  const external=externalBrowserUrl(link),chrome=chromeBrowserUrl(link,ua);
  assert.equal(new URL(external).hash,u.hash);assert.deepEqual(parseTicket(external,base,now),ticket);
  const web=chrome.replace(/^googlechromes:/,'https:');assert.equal(new URL(web).hash,u.hash);assert.deepEqual(parseTicket(web,base,now),ticket);
 }
});
test('LINE handoff attempts once with scan fragment intact; marked retry prevents a redirect loop',()=>{
 const calls=[];assert.equal(openChromeFromLine({userAgent:'Android Line/15',href:link,navigate:x=>calls.push(x),schedule:()=>assert.fail()}),true);
 assert.equal(calls.length,1);assert.deepEqual(parseTicket(calls[0],base,now),ticket);
 assert.equal(openChromeFromLine({userAgent:'Android Line/15',href:calls[0],navigate:()=>assert.fail()}),false);
 assert.equal(mountLineHandoff({window:{navigator:{userAgent:'Safari'}},document:{}}),false);
});
test('only exact LINE markers are allowed, not arbitrary query payloads or duplicate markers',()=>{
 for(const suffix of ['&token=secret','&openExternalBrowser=1','&tvExternal=0','&redirect=https://evil.example']){
  const bad=link.replace('#',suffix+'#');assert.throws(()=>parseTicket(bad,base,now));
 }
});
test('Google sign-in may reload: pending scan resumes once, keeps original expiry and rejects stale/foreign scans',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const first=capturePairingEntry({href:link,storage,now});assert.equal(first.code,'001234');
 const clean=link.split('#')[0],resume=capturePairingEntry({href:clean,storage,now:now+1000});assert.equal(resume.link,link);resume.clear();assert.equal(capturePairingEntry({href:clean,storage,now}).link,null);
 capturePairingEntry({href:link,storage,now});assert.match(capturePairingEntry({href:clean,storage,now:now+TTL}).error,/過期/);assert.equal(store.size,0);
 storage.setItem('7pk-tv-pending-scan-v1',link.replace('vincenttuan.github.io','evil.example'));
 assert.equal(capturePairingEntry({href:clean,storage,now}).link,null);
 const disabled={getItem(){throw Error();},setItem(){throw Error();},removeItem(){throw Error();}};
 assert.equal(capturePairingEntry({href:link,storage:disabled,now}).link,link);
});
test('actual auth continuation auto-connects once for signed-in scan and after Google login, without a second confirmation',()=>{
 const js=readFileSync(new URL('../dist/tv-preview/control.js',import.meta.url),'utf8'),fn=js.slice(js.indexOf('function authChanged(next){'),js.indexOf('async function initializeAuth(){'));
 for(const startsSignedIn of [true,false]){
  const nodes={},events=[];const ctx={authInitialized:false,user:null,initialLink:link,sessionKey:'',ticket:null,identity:null,scannedEntry:{clear:()=>events.push('clear')},$:id=>nodes[id]??={},restoreSaved(){},render(){},message(){},closeConnection(){},readTicket:value=>{assert.equal(value,link);ctx.ticket=ticket;events.push('read');},connect:()=>events.push('connect')};
  vm.createContext(ctx);vm.runInContext(fn,ctx);
  if(!startsSignedIn){ctx.authChanged(null);assert.deepEqual(events,[]);assert.match(nodes.authStatus.textContent,/只需登入/);}
  ctx.authChanged({uid:'test-user'});ctx.authChanged({uid:'test-user'});
  assert.deepEqual(events,['clear','read','connect']);assert.equal(ctx.initialLink,null);
 }
});
