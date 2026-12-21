import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {CloudTVSession} from '../dist/tv/cloud-session.js';
import {initializeRecord,safeView} from '../server/game.js';
const base=()=>safeView(initializeRecord(1000));
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
function services(){
 const instances=[];
 class Service{
   constructor(user,options){this.user=user;this.options=options;this.enabled=true;this.connected=true;instances.push(this);}
   subscribe(){return ()=>{};}async load(){return base();}dispose(){this.closed=true;}
 }
 return {Service,instances};
}
test('original game passes notices for its active session only and refreshes the notice after account changes',async()=>{
 const js=read('dist/ui.js'),fn=js.slice(js.indexOf('async function selectSession(nextUser){'),js.indexOf('async function execute('));
 const {Service,instances}=services(),shown=[],refreshed=[],nodes={};
 const ctx={challenge:{reset(){}},session:0,stateLoaded:false,presence:null,collectionController:null,collection:null,service:null,unsubscribe:null,user:null,rankingSync:null,
   leaderboard:{session(){}},syncRanking(){},freshState:base,state:null,notice:null,busy:false,render(){},cloudMode:true,dbAPI:{},database:{},
   CloudGameService:Service,createPresence:()=>({close(){}}),publishRanking(){},ready:()=>true,$:id=>nodes[id]??={},
   usageNotice:{refresh(){refreshed.push(ctx.user?.uid??null);},observe(value){shown.push(value);}}};
 vm.createContext(ctx);vm.runInContext(fn,ctx);
 await ctx.selectSession({uid:'a'});instances[0].options.onUsage('a warning');
 await ctx.selectSession({uid:'b'});instances[0].options.onUsage('stale a warning');instances[1].options.onUsage('b warning');
 await ctx.selectSession(null);instances[1].options.onUsage('signed out warning');
 assert.deepEqual(shown,['a warning','b warning']);assert.deepEqual(refreshed,['a','b',null]);assert.equal(instances[0].closed,true);assert.equal(instances[1].closed,true);
});
test('TV cloud service callback is isolated by account and reconnect generation, without disabling play for warnings',async()=>{
 const js=read('dist/tv/control.js'),factory=js.slice(js.indexOf('const cloud=new CloudTVSession'),js.indexOf('const leaderboard='));
 const {Service,instances}=services(),shown=[];
 const ctx={CloudTVSession,CloudGameService:Service,accountGeneration:1,user:{uid:'a'},dbAPI:{},database:{},usageNotice:{observe:v=>shown.push(v)},cloudChanged(){}};
 vm.createContext(ctx);vm.runInContext(factory+'\nglobalThis.session=cloud;',ctx);
 await ctx.session.connect(ctx.user);instances[0].options.onUsage('a warning');assert.equal(ctx.session.canAct,true);
 ctx.accountGeneration++;ctx.user={uid:'b'};await ctx.session.connect(ctx.user);instances[0].options.onUsage('stale a');instances[1].options.onUsage('b warning');
 ctx.accountGeneration++;await ctx.session.connect(ctx.user);instances[1].options.onUsage('stale same-account connection');instances[2].options.onUsage('fresh b');
 assert.deepEqual(shown,['a warning','b warning','fresh b']);assert.equal(ctx.session.canAct,true);ctx.session.close();
});
