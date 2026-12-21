import {defaultRates,validRates,challengeRate,challengeTiers} from '../dist/challenge.js';
import {GameError} from './game.js';

// 只在達門檻開新局時讀一次屬性。公開副本走原有 serviceStatus 訂閱。
function readRateConfig(){
 const raw=PropertiesService.getScriptProperties().getProperty('PUBLIC_DEAL_RATES_V2');
 if(raw==null)return defaultRates;
 let config;try{config=JSON.parse(raw);}catch{}
 if(!validRates(config))throw new GameError('unavailable','分級規則暫時無法讀取，沒有扣分。');
 return config;
}
function publicRatesOf(config){
 const {revision,challenge}=config;
 return {revision,challenge};
}
// 舊 UI 沒有規則列，用既有錯誤訊息提示。僅限同帳號、同一局、同押分、同發牌方式的下一次明確操作。
// 快取提前失效只會重新提示，沒有任何帳目或牌面保存在快取。
function legacyRateNotice(context,payload,revision,bp){
 const message='高手模式 · 強制未中獎 '+bp/100+'%，未扣分。確認請再按發牌。';
 if(!context)throw new GameError('failed-precondition',message);
 const key=['7pk-notice',context.uid,context.revision,revision,bp,payload.mode,payload.bet,payload.challenge||''].join(':');
 let confirmed=false;
 try{
  const cache=CacheService.getScriptCache(),first=cache.get(key);
  if(first&&first!==context.requestId)confirmed=true;
  else if(!first)cache.put(key,context.requestId,90);
 }catch{throw new GameError('failed-precondition','請重新整理以查看高手模式規則，未扣分。');}
 if(!confirmed)throw new GameError('failed-precondition',message);
}
export function challengePolicy(credits,payload,config,context){
 if(credits<challengeTiers[0][0]){
  if(payload.challenge)throw new GameError('failed-precondition','未滿 1,000 萬分，請直接發牌。');
  return null;
 }
 const rules=config||readRateConfig(),bp=challengeRate(credits,rules.challenge);
 if(payload.seenBp===undefined&&payload.rateRevision===undefined){
  legacyRateNotice(context,payload,rules.revision,bp);
 }else if(payload.rateRevision!==rules.revision||payload.seenBp!==bp){
  throw new GameError('failed-precondition','高手模式比例已更新，未扣分。請確認新比例後再發牌。');
 }
 return {id:'public-v2',bp,revision:rules.revision,threshold:10000000,rampEnd:2000000000,lossPercent:rules.challenge[3]};
}
function validateRateAdmin(c){
 const bad=()=>{throw new GameError('invalid-argument','請確認規則版本與百分比。');};
 if(c.game!=='7pk'||!['setRates','syncRates'].includes(c.action)||typeof c.requestId!=='string'||!/^[a-f0-9-]{36}$/.test(c.requestId))bad();
 const saving=c.action==='setRates';
 const keys=saving?['game','requestId','action','revision','challenge']:['game','requestId','action'];
 if(Object.keys(c).some(k=>!keys.includes(k))||(saving&&(!validRates(c)||c.revision>=Number.MAX_SAFE_INTEGER)))bad();
 return c;
}
function manageRates(c,developer){
 if(!developer)throw new GameError('permission-denied','僅限已驗證的 7PK 開發者。');
 let config;
 // 樂觀版本檢查與去重在同一個短鎖完成；任何網路操作都在釋放鎖後。
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(1500))throw new GameError('unavailable','其他設定正在儲存，請稍後重試。');
 try{
  config=readRateConfig();
  if(c.action==='setRates'){
   if(config.requestId===c.requestId){
    if(config.revision!==c.revision+1||JSON.stringify(c.challenge)!==JSON.stringify(config.challenge))
     throw new GameError('request-reused','這筆變更已經處理，請重新同步。');
   }else{
    if(config.revision!==c.revision)throw new GameError('conflict','設定已變更，請先同步最新設定。');
    config={...publicRatesOf(c),revision:c.revision+1,requestId:c.requestId,updatedAt:Date.now()};
    PropertiesService.getScriptProperties().setProperty('PUBLIC_DEAL_RATES_V2',JSON.stringify(config));
   }
  }
 }finally{lock.releaseLock();}
 // 只寫既有狀態下的獨立節點，不碰玩家資料或遊戲開關。舊請求不得覆蓋較新版本。
 const path='/serviceStatus/dealRates',data=publicRatesOf(config);
 for(let attempt=0;attempt<3;attempt++){
  const snap=databaseRequest(path);
  if(snap.value?.revision>data.revision)throw new GameError('conflict','有更新的規則，請重新同步。');
  if(snap.value&&JSON.stringify(publicRatesOf(snap.value))===JSON.stringify(data))return data;
  if(!snap.etag)break;
  if(!databaseRequest(path,'put',data,snap.etag).conflict)return data;
 }
 throw new GameError('unavailable','請按同步設定確認公開版本。');
}
