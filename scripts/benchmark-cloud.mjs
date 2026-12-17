// 隔離量測：只用記憶體假 Firebase／HTTP，不登入、不連正式資料庫、不下注。
import {execFileSync} from 'node:child_process';
import {CloudGameService as Current} from '../dist/secure-service.js';
import {initializeRecord,safeView} from '../server/game.js';
const baseline=execFileSync('git',['show','e55f5f0:dist/secure-service.js'],{encoding:'utf8'});
const {CloudGameService:Previous}=await import('data:text/javascript;base64,'+Buffer.from(baseline).toString('base64'));
const status={gameEnabled:true,apiUrl:'https://script.google.com/macros/s/synthetic/exec'};
async function sample(Service,action){
 const state=safeView(initializeRecord(1000)),listeners=new Map(),timers=new Set();let posts=0;
 const later=(fn,ms)=>{const timer=setTimeout(()=>{timers.delete(timer);fn();},ms);timers.add(timer);return timer;};
 const api={ref:(_,path)=>path,onValue(path,callback){listeners.set(path,callback);later(()=>callback({val:()=>path==='serviceStatus'?status:path==='.info/connected'?true:state}),5);return ()=>listeners.delete(path);}};
 const service=new Service({uid:'synthetic',getIdToken:async()=>'synthetic-not-a-token'},{api,db:{},storage:null,fetcher:async(_,options)=>{
   posts++;const {command}=JSON.parse(options.body);
   const next=action==='load'?state:{...state,revision:1,credits:490,receipts:{[command.requestId]:1}};
   if(action!=='load')later(()=>listeners.get('accounts/synthetic/public')?.({val:()=>next}),30);
   return new Promise(resolve=>later(()=>resolve({ok:true,json:async()=>({ok:true,requestId:command.requestId,state:next})}),250));
 }});
 const start=performance.now();
 if(action==='load')await service.load();else await service.execute('deal',{bet:10,mode:'formula'},0);
 const ms=Math.round(performance.now()-start);service.dispose();for(const timer of timers)clearTimeout(timer);return {ms,posts};
}
for(const [label,Service] of [['before',Previous],['after',Current]])for(const action of ['load','deal']){
 const samples=[];for(let i=0;i<3;i++)samples.push(await sample(Service,action));
 console.log(JSON.stringify({label,action,synthetic:true,snapshotDelay:5,ackDelay:30,httpDelay:250,samples}));
}
