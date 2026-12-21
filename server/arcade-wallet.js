import {MAX_CREDITS,validSaved} from '../dist/engine.js';
import {GameError,storedGame,safeView} from './game.js';
import {recordMonitorTransition,monitorProjection} from './monitor.js';
import {leaderboardEntry} from '../dist/leaderboard-entry.js';

// 純帳戶轉換：中央服務驗證身分及轉帳封包，並以原帳戶 ETag 提交結果。
// 此模組不連線、不建立玩家、不直接修改資料庫，也不負責跨資料庫提交順序。
const WALLET_GAME='golden-poker-7pk';
const WALLET_GAMES=['small-mary','golden-poker-5pk',WALLET_GAME];
const walletFail=(code,message)=>{throw new GameError(code,message);};
const walletKey=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
function walletFingerprint(t){
  // 名稱僅供顯示，不參與身份或金額驗證；不可用名稱替代兩端 UID。
  return JSON.stringify([t.sourceGame,t.sourceUid,t.targetGame,t.targetUid,t.recipientMode,t.amount,t.sourceRevision]);
}
export function validate(record,direction,transfer,now){
  const t=transfer;
  if(!['outgoing','incoming'].includes(direction)||!t||typeof t!=='object'||Array.isArray(t)||
    !walletKey(t.sourceUid)||!walletKey(t.targetUid)||
    typeof t.requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(t.requestId)||
    t.id!==`${t.sourceGame}:${t.sourceUid}:${t.requestId}`||
    !WALLET_GAMES.includes(t.sourceGame)||!WALLET_GAMES.includes(t.targetGame)||
    !['self','other'].includes(t.recipientMode)||
    typeof t.sourceName!=='string'||t.sourceName.length>40||typeof t.targetName!=='string'||t.targetName.length>40||
    !Number.isSafeInteger(t.amount)||t.amount<1||t.amount>100000||
    !Number.isSafeInteger(t.sourceRevision)||t.sourceRevision<0||
    !Number.isSafeInteger(t.at)||t.at<0||!Number.isSafeInteger(now)||now<t.at)
    walletFail('invalid-argument','轉帳格式不正確。');
  if((direction==='outgoing'?t.sourceGame:t.targetGame)!==WALLET_GAME||
    (t.sourceGame===t.targetGame&&t.sourceUid===t.targetUid))walletFail('invalid-argument','轉帳遊戲或收款帳號不正確。');
  const s=storedGame(record?.game);
  if(!record||record.schema!==1||!validSaved(s)||record.revision!==s.revision)
    walletFail('data-loss','帳戶資料需要檢查。');
  const receipts=record.arcadeTransfers?.[direction]||{};
  if(Object.hasOwn(receipts,t.id)){
    const receipt=receipts[t.id];
    if(receipt.fingerprint!==walletFingerprint(t)||receipt.at!==t.at||receipt.sourceName!==t.sourceName||receipt.targetName!==t.targetName)
      walletFail('request-reused','相同轉帳編號不可變更內容。');
    // 先查永久回執：已成功轉帳即使後來已開局、版本改變或餘額不足，仍可重試。
    return {duplicate:true,receipt};
  }
  if(record.revision>=Number.MAX_SAFE_INTEGER-1)walletFail('out-of-range','操作版本已達上限。');
  if(direction==='outgoing'){
    if(record.revision!==t.sourceRevision)walletFail('conflict','帳戶已更新，請重新確認轉帳。');
    if(!['BET_INIT','SHOWDOWN'].includes(s.phase)||s.win!==0)walletFail('failed-precondition','請先完成牌局並收分。');
    if(s.credits<t.amount)walletFail('failed-precondition','可用積分不足。');
  // 收款不能占用既有 WIN 的收分空間；以減法比較避免總和溢位。
  }else if(s.credits>MAX_CREDITS-s.win-t.amount)walletFail('out-of-range','收款帳戶積分與未收獎金已達上限。');
  return {duplicate:false};
}
export function plan(record,transfer,direction,now){
  const checked=validate(record,direction,transfer,now);
  if(checked.duplicate)return {record,receipt:checked.receipt,duplicate:true};
  const before=storedGame(record.game),revision=record.revision+1;
  const game={...before,credits:before.credits+(direction==='incoming'?transfer.amount:-transfer.amount),revision};
  const receipt={id:transfer.id,requestId:transfer.requestId,direction,sourceGame:transfer.sourceGame,sourceUid:transfer.sourceUid,sourceName:transfer.sourceName,
    targetGame:transfer.targetGame,targetUid:transfer.targetUid,targetName:transfer.targetName,recipientMode:transfer.recipientMode,amount:transfer.amount,sourceRevision:transfer.sourceRevision,
    at:transfer.at,appliedAt:now,revision,beforeCredits:before.credits,afterCredits:game.credits,fingerprint:walletFingerprint(transfer)};
  // 永久轉帳回執不可隨遊戲回執或 32 筆監控輪替而剪裁。
  const arcadeTransfers={...record.arcadeTransfers,[direction]:{...record.arcadeTransfers?.[direction],[transfer.id]:receipt}};
  const next={...record,game,revision,updatedAt:now,arcadeTransfers};
  next.monitor=recordMonitorTransition(record,next,{action:direction==='incoming'?'transfer-in':'transfer-out',requestId:transfer.id},now);
  for(const key of ['baseline','spent','collected','daily','transferIn','transferOut','gameNet','unexplained']){
    if(!Number.isSafeInteger(next.monitor.sources[key]))walletFail('out-of-range','帳戶收支數值需要檢查。');
  }
  next.public=safeView(next);
  return {record:next,receipt,duplicate:false};
}
export function projections(record,profile){
  if(!profile||!walletKey(profile.uid))walletFail('invalid-argument','投影帳號不正確。');
  const {summary,audit}=monitorProjection(record,profile);
  return [
    {path:'auditEvents/'+profile.uid,value:audit,revisionField:'headRevision'},
    {path:'monitorPlayers/'+profile.uid,value:summary,revisionField:'revision'},
    {path:'leaderboard/'+profile.uid,value:{...leaderboardEntry(profile,record.game),verified:true},revisionField:'revision'}
  ];
}
