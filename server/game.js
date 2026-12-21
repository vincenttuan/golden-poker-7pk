import {MAX_BET,freshState,validSaved,reduceAction,isStage} from '../dist/engine.js';
import {initializeMonitor,recordMonitorTransition} from './monitor.js';

export class GameError extends Error {constructor(code,message){super(message);this.code=code;}}
const fail=(code,message)=>{throw new GameError(code,message);};
const fields={load:[],deal:['bet','mode'],advance:['raise'],collect:[],double:[],guess:['choice'],daily:[]};
export function validateCommand(c){
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!['game','rulesVersion','action','payload','revision','requestId'].includes(k))||c.game!=='7pk'||c.rulesVersion!==1||!Object.hasOwn(fields,c.action)||!Number.isSafeInteger(c.revision)||c.revision<0||typeof c.requestId!=='string'||!/^[a-f0-9-]{36}$/.test(c.requestId))fail('invalid-argument','操作格式錯誤。');
  const p=c.payload;
  if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!(c.action==='deal'&&['challenge','rateRevision','seenBp'].includes(k))&&!fields[c.action].includes(k)))fail('invalid-argument','不接受自訂積分、牌面、時間或帳號。');
  if(c.action==='deal'&&Object.hasOwn(p,'challenge')&&p.challenge!=='tier-v1')fail('invalid-argument','不支援的挑戰版本，請重新整理。');
  if(c.action==='deal'&&(!Number.isSafeInteger(p.bet)||p.bet<1||p.bet>MAX_BET||!['random','formula'].includes(p.mode)))fail('invalid-argument','底注或模式不正確。');
  if(c.action==='deal'&&('rateRevision' in p||'seenBp' in p)&&(!Number.isSafeInteger(p.rateRevision)||p.rateRevision<0||!Number.isInteger(p.seenBp)||p.seenBp<0||p.seenBp>10000))fail('invalid-argument','請重新確認高分規則。');
  if(c.action==='advance'&&typeof p.raise!=='boolean')fail('invalid-argument','請選擇加注或繼續。');
  if(c.action==='guess'&&!['big','small'].includes(p.choice))fail('invalid-argument','請選擇大或小。');
  return c;
}
// RTDB 不保存空陣列與 null；只還原這些欄位，不替缺漏的積分補發 1,000 分。
export function storedGame(s){return {...s,hand:s?.hand||[],deck:s?.deck||[],result:s?.result||null,formula:s?.formula??null,formulaRules:s?.formulaRules??null,doubleCard:s?.doubleCard??null,doubleOutcome:s?.doubleOutcome??null,lastDaily:s?.lastDaily||''};}
export function safeView(record){
  const s=storedGame(record.game);
  const result=s.result?{id:s.result.id,name:s.result.name,multiplier:s.result.multiplier,indices:s.result.indices}:null;
  // 明確白名單：未開牌、牌堆、亂數密鑰及內部欄位永不傳到瀏覽器。
  return {version:1,game:'7pk',revision:record.revision,credits:s.credits,bet:s.bet,totalBet:s.totalBet,phase:s.phase,mode:s.mode,formula:s.formula,formulaRules:s.formulaRules,
    hand:s.hand.map((c,i)=>isStage(s)&&i===1?null:c),win:s.win,result,rounds:s.rounds,doubles:s.doubles,doubleCard:s.doubleCard,doubleOutcome:s.doubleOutcome,lastDaily:s.lastDaily,
    ...(record.dealTerms?{dealTerms:{bp:record.dealTerms.bp,tier:record.dealTerms.tier,revision:record.dealTerms.revision}}:{}),
    ...(record.challengeBp?{challengeBp:record.challengeBp}:{}),
    receipts:record.acks||{},updatedAt:record.updatedAt,verified:true};
}
export function initializeRecord(now){
  const record={schema:1,game:freshState(),revision:0,createdAt:now,updatedAt:now,receipts:{},acks:{},order:[]};record.public=safeView(record);return record;
}
export function planAction(record,command,env){
  const c=validateCommand(command),s=storedGame(record.game);
  if(record.schema!==1||!validSaved(s)||s.revision!==record.revision)fail('data-loss','雲端存檔需要檢查，原資料已保留。');
  if(c.action==='load')return {record,duplicate:true};
  // 固定順序序列化，鍵的傳送順序不影響重送判定。
  // 一般發牌的指紋保持完全相同，舊客戶端重送已完成操作時仍能取得原回執。
  const keys=c.payload.challenge?[...fields[c.action],'challenge']:[...fields[c.action]];
  if(c.action==='deal'&&'rateRevision' in c.payload)keys.push('rateRevision','seenBp');
  const fingerprint=JSON.stringify([c.action,c.revision,keys.map(k=>c.payload[k])]);
  if(Object.hasOwn(record.receipts||{},c.requestId)){
    if(record.receipts[c.requestId].fingerprint!==fingerprint)fail('request-reused','同一操作編號不可改成不同內容。');
    return {record,duplicate:true};
  }
  if(c.revision!==record.revision)fail('conflict','其他分頁已更新進度，請同步後再試。');
  if(record.lastActionAt&&env.now-record.lastActionAt<220)fail('rate-limited','操作太快，請稍候再試。');
  if(record.revision>=Number.MAX_SAFE_INTEGER-1)fail('out-of-range','操作版本已達上限。');
  const random={now:env.now};let selectedDeal;
  if(c.action==='deal'){
    selectedDeal=env.selectDeal?env.selectDeal(s,c.payload):{deck:env.deck(),formula:env.formula()};
    if(c.payload.challenge&&!selectedDeal.control?.active&&!selectedDeal.terms)fail('failed-precondition','高分挑戰尚未開放。');
    random.deck=selectedDeal.deck;random.formula=selectedDeal.formula;
  }
  if(c.action==='guess')random.card=env.card();
  let game;try{game={...reduceAction(s,c.action,c.payload,random),revision:record.revision+1};}catch(e){fail('failed-precondition',e.message);}
  if(!validSaved(game))fail('out-of-range','積分或牌局超過可處理範圍。');
  const receipts={...record.receipts},acks={...record.acks},order=[...(record.order||[])];
  receipts[c.requestId]={fingerprint,revision:game.revision};acks[c.requestId]=game.revision;order.push(c.requestId);
  // 回執和牌局一次提交；超過 16 筆的舊請求仍被 revision 阻擋。
  if(order.length>16){const old=order.shift();delete receipts[old];delete acks[old];}
  const next={...record,game,revision:game.revision,updatedAt:env.now,lastActionAt:env.now,receipts,acks,order};
  if(c.action==='deal'){
    if(selectedDeal.terms)next.dealTerms=selectedDeal.terms;else delete next.dealTerms;
    delete next.challengeBp;
    if(selectedDeal.control)next.dealControl=selectedDeal.control;else delete next.dealControl;}
  next.monitor=recordMonitorTransition(record,next,c,env.now);next.public=safeView(next);
  return {record:next,duplicate:false};
}
export function applyCommand(store,uid,command,env){
  validateCommand(command);
  for(let attempt=0;attempt<3;attempt++){
    const snapshot=store.read(uid);let record=snapshot.value;
    if(!record){if(command.action!=='load')fail('failed-precondition','請先載入帳號。');record=initializeRecord(env.now);}
    const missingMonitor=!record.monitor;
    if(missingMonitor)record={...record,monitor:initializeMonitor(record,env.now,!!snapshot.value)};
    const planned=planAction(record,command,env);
    if(snapshot.value&&planned.duplicate&&!missingMonitor){env.onRecord?.(planned.record);return safeView(planned.record);}
    if(!snapshot.etag)fail('unavailable','無法確認雲端存檔版本。');
    if(store.compareAndSet(uid,snapshot.etag,planned.record)){env.onRecord?.(planned.record);return safeView(planned.record);}
  }
  fail('conflict','同一帳號有其他操作，請同步後再試。');
}
