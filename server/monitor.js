import {leaderboardEntry} from '../dist/leaderboard-entry.js';
import {sameProjection} from './projection-equality.js';

export const MONITOR_HISTORY_LIMIT=32;
export function initializeMonitor(record,now,legacy=true){
  // 只建立現有餘額基準，絕不補造開始監控以前的交易。
  return {schemaVersion:1,auditSince:now,lastAction:'baseline',
    sources:{baseline:record.game.credits,spent:0,collected:0,daily:0,transferIn:0,transferOut:0,gameNet:0,unexplained:0,legacy},
    audit:{schemaVersion:1,headRevision:record.revision,oldestRevision:record.revision,events:{}}};
}
export function recordMonitorTransition(before,after,command,now){
  const previous=before.monitor||initializeMonitor(before,now,true);
  const a=before.game,b=after.game,delta=b.credits-a.credits;
  const sources={transferIn:0,transferOut:0,...previous.sources};
  if(command.action==='deal'||command.action==='advance')sources.spent-=delta;
  if(command.action==='collect')sources.collected+=delta;
  if(command.action==='daily')sources.daily+=delta;
  if(command.action==='transfer-in')sources.transferIn+=delta;
  if(command.action==='transfer-out')sources.transferOut-=delta;
  sources.gameNet=sources.collected-sources.spent;
  sources.unexplained=b.credits-(sources.baseline+sources.gameNet+sources.daily+sources.transferIn-sources.transferOut);
  const settled=command.action==='advance'&&b.phase==='SHOWDOWN';
  const latestResult=settled?{id:b.result.id,name:b.result.name,multiplier:b.result.multiplier,at:now,round:b.rounds}:previous.latestResult;
  const event={revision:after.revision,requestId:command.requestId,at:now,action:command.action,round:b.rounds,
    beforeCredits:a.credits,afterCredits:b.credits,deltaCredits:delta,beforeWin:a.win,afterWin:b.win,
    bet:b.bet,phaseBefore:a.phase,phaseAfter:b.phase,resultId:b.result?.id||'',resultName:b.result?.name||'',source:'server'};
  // 稽核與餘額在同一個帳戶 CAS 提交；重送不會再新增事件。
  const events={...(previous.audit.events||{}),['slot'+(after.revision%MONITOR_HISTORY_LIMIT)]:event};
  const audit={schemaVersion:1,headRevision:after.revision,oldestRevision:Math.min(...Object.values(events).map(e=>e.revision)),events};
  return {...previous,sources,lastAction:command.action,lastDelta:delta,audit,...(latestResult?{latestResult}:{})};
}
export function monitorProjection(record,player){
  const s=record.game,m=record.monitor;
  if(!m||m.schemaVersion!==1||m.audit.headRevision!==record.revision)throw new Error('Monitoring revision mismatch');
  const identity=leaderboardEntry(player,{credits:s.credits,revision:record.revision});
  const riskFlags=[];
  if(m.sources.legacy)riskFlags.push('legacy_baseline');
  if(Math.abs(m.lastDelta||0)>=1000000)riskFlags.push('large_credit_change');
  if(m.sources.unexplained!==0)riskFlags.push('balance_mismatch');
  // 白名單投影：監控也不能取得手牌、暗牌、剩餘牌堆或登入憑證。
  const summary={schemaVersion:1,gameId:'golden-poker-7pk',name:identity.name,photoURL:identity.photoURL,
    credits:s.credits,bet:s.bet,totalBet:s.totalBet,win:s.win,phase:s.phase,rounds:s.rounds,doubles:s.doubles,
    revision:record.revision,updatedAt:record.updatedAt,lastAction:m.lastAction,source:'server',
    riskFlags,auditSince:m.auditSince,auditThroughRevision:m.audit.headRevision,sources:{...m.sources},
    ...(m.latestResult?{latestResult:{...m.latestResult}}:{}),
    ...(record.dealControl?{dealPolicy:{id:record.dealControl.id,active:record.dealControl.active,...(record.dealControl.threshold!==undefined?{threshold:record.dealControl.threshold,lossPercent:record.dealControl.lossPercent}:{})}}:{})};
  return {summary,audit:m.audit};
}
export function publishMonitor(store,player,record){
  const {summary,audit}=monitorProjection(record,player);
  // 先發布稽核，再發布宣告該 revision 已有稽核的摘要；舊請求不可覆蓋新資料。
  for(const [path,value,field] of [['auditEvents',audit,'headRevision'],['monitorPlayers',summary,'revision']]){
    let done=false;
    for(let attempt=0;attempt<3;attempt++){
      const snapshot=store.read(path,player.uid),old=snapshot.value;
      if(old&&old[field]>value[field]){done=true;break;}
      if(old&&sameProjection(old,value)){done=true;break;}
      if(!snapshot.etag)throw new Error('Monitoring ETag unavailable');
      if(store.compareAndSet(path,player.uid,snapshot.etag,value)){done=true;break;}
    }
    if(!done)throw new Error('Monitoring projection conflict');
  }
}
