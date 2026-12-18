import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CloudTVSession} from '../dist/tv/cloud-session.js';
import {CloudGameService} from '../dist/secure-service.js';
import {view,emptyState} from '../dist/tv/model.js';
import {validFrame,ticketURL,parseTicket,TTL} from '../dist/tv/protocol.js';
import {initializeRecord,safeView,planAction} from '../server/game.js';
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const store=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
function harness({loseFirstDeal=false}={}){
 let record=initializeRecord(1800000000000),now=1800000001000,lost=false;const commands=[];
 const session=new CloudTVSession({createService:user=>new CloudGameService(user,{endpoint:'https://example.test/game',storage:store(),timeout:40,fetcher:async(url,options)=>{
   const {command}=JSON.parse(options.body);commands.push(command);now+=1000;
   try{
     record=planAction(record,command,{now,deck:()=>Array.from({length:54},(_,i)=>i),formula:()=>1,card:()=>8}).record;
     if(loseFirstDeal&&command.action==='deal'&&!lost){lost=true;return new Promise(()=>{});}
     return {ok:true,json:async()=>({ok:true,requestId:command.requestId,state:safeView(record)})};
   }catch(e){return {ok:true,json:async()=>({ok:false,error:{code:e.code,message:e.message}})};}
 }})});
 return {session,commands,get record(){return record;}};
}
const user={uid:'synthetic-only',getIdToken:async()=>'synthetic-token'};
test('formal TV uses server actions for deal, all stages, double, collect and daily; no score import',async()=>{
 const h=harness(),s=h.session;assert.equal(s.canAct,false);assert.equal(s.state,null);await s.connect(user);assert.equal(s.state.credits,500);
 await s.run('deal',{bet:10,mode:'formula',credits:9999999,deck:[0,1]});assert.equal(s.state.credits,490);assert.equal(s.state.hand[1],null);
 assert.deepEqual(h.commands.at(-1).payload,{bet:10,mode:'formula'});
 for(let i=0;i<3;i++)await s.run('advance',{raise:true});assert.equal(s.state.phase,'SHOWDOWN');assert.ok(s.state.win>0);
 await s.run('guess',{choice:'big'});assert.equal(s.state.doubleOutcome,'win');const before=s.state.credits,prize=s.state.win;
 await s.run('collect');assert.equal(s.state.credits,before+prize);await s.run('daily');assert.equal(s.state.credits,before+prize+150);
 await assert.rejects(s.run('daily'));s.close();
});
test('lost cloud reply keeps score unchanged locally, blocks new actions, retries exact command once',async()=>{
 const h=harness({loseFirstDeal:true}),s=h.session;await s.connect(user);
 await assert.rejects(s.run('deal',{bet:10,mode:'random'}),{code:'deadline-exceeded'});
 assert.equal(s.state.credits,500);assert.equal(h.record.game.credits,490);assert.equal(s.canAct,false);
 await assert.rejects(s.run('advance',{raise:false}));const pending=s.service.pending;
 await s.run('load');assert.deepEqual(h.commands.slice(-2),[pending,pending]);assert.equal(s.state.credits,490);assert.equal(s.state.revision,1);assert.equal(s.service.pending,null);s.close();
});
test('display frame excludes receipts, account fields and credentials; never accepts trial state',()=>{
 const record=initializeRecord(1000),safe={...safeView(record),uid:'private',idToken:'secret',accessToken:'secret',receipts:{private:1}};
 const frame=view(safe);assert.equal(validFrame({type:'frame',seq:0,view:frame}),true);
 for(const key of ['uid','idToken','accessToken','receipts','deck','updatedAt'])assert.equal(key in frame,false);
 assert.equal(frame.preview,false);assert.throws(()=>view(emptyState()));assert.throws(()=>view({...safe,verified:false}));
 assert.equal(validFrame({type:'frame',seq:0,view:{...frame,preview:true}}),false);
 const next=planAction(record,{game:'7pk',rulesVersion:1,action:'deal',payload:{bet:10,mode:'formula'},revision:0,requestId:crypto.randomUUID()},{now:2000,deck:()=>Array.from({length:54},(_,i)=>i),formula:()=>1}).record;
 assert.equal(view(safeView(next)).hand[1],null);
});
test('account switch and late callback cannot restore previous account state',async()=>{
 const late=defer();let listener;
 const fake={enabled:true,connected:true,subscribe:fn=>{listener=fn;return ()=>{};},dispose(){},load:()=>late.promise};
 const s=new CloudTVSession({createService:()=>fake});const loading=s.connect(user);s.close();late.resolve(safeView(initializeRecord(1000)));await loading;listener(safeView(initializeRecord(1000)));
 assert.equal(s.ready,false);assert.equal(s.state,null);assert.equal(s.canAct,false);
});
test('server subscription follows other device revisions without rolling back or bypassing disconnect/quota',async()=>{
 let listener;const initial=safeView(initializeRecord(1000));const fake={enabled:true,connected:true,subscribe:fn=>{listener=fn;return ()=>{};},dispose(){},load:async()=>initial};
 const s=new CloudTVSession({createService:()=>fake});await s.connect(user);listener({...initial,revision:3,credits:620});listener({...initial,revision:2,credits:999});assert.equal(s.state.credits,620);
 fake.connected=false;assert.equal(s.canAct,false);fake.connected=true;fake.quota={remainingMs:()=>300000};assert.equal(s.canAct,false);fake.quota={remainingMs:()=>0};assert.equal(s.canAct,true);s.close();
});
test('service construction failure leaves a retryable screen without invented credits',async()=>{
 const s=new CloudTVSession({createService:()=>{throw Error('network');}});await assert.rejects(s.connect(user));assert.equal(s.busy,false);assert.equal(s.ready,false);assert.equal(s.state,null);
});
test('formal QR targets unlisted root control, rejects preview QR and does not expose Google credentials',()=>{
 const now=1800000000000,t={room:'a'.repeat(32),key:'b'.repeat(64),code:'123456',expires:now+TTL};
 const base='https://vincenttuan.github.io/golden-poker-7pk/tv.html',link=ticketURL(t,base);assert.equal(new URL(link).pathname,'/golden-poker-7pk/tv_control.html');assert.deepEqual(parseTicket(link,base,now),t);
 assert.throws(()=>parseTicket(link.replace('/tv_control.html','/tv-preview/tv_control.html'),base,now));
 for(const name of ['tv.html','tv_control.html'])assert.match(readFileSync(new URL('../dist/'+name,import.meta.url),'utf8'),/noindex,nofollow,noarchive/);
 for(const name of ['index.html','game-links.js'])assert.doesNotMatch(readFileSync(new URL('../dist/'+name,import.meta.url),'utf8'),/tv_control\.html|tv\.html/);
 const source=readFileSync(new URL('../dist/tv/model.js',import.meta.url),'utf8');assert.doesNotMatch(source,/reduceAction|freshState|demonstration|restore\(/);
 const control=readFileSync(new URL('../dist/tv/control.js',import.meta.url),'utf8');assert.doesNotMatch(control,/JSON.stringify\(\{state|7pk-tv-preview-session|\bact\(/);assert.match(control,/new CloudGameService/);
});
