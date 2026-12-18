export const VERSION='0.2.6-test';
export const TTL=3*60*1000;
export const ROOM_TTL=4*60*60*1000;
export const shouldRotatePairing=(room,holder,ready,now=Date.now())=>!!room&&!holder&&ready&&now>=room.expires;
const tokenPattern=/^[a-f0-9]{64}$/;
const idPattern=/^[a-f0-9]{32}$/;
export const randomHex=(bytes=32)=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),n=>n.toString(16).padStart(2,'0')).join('');
export function ticketURL(ticket,base){
  const url=new URL('tv_control.html',base);
  url.searchParams.set('openExternalBrowser','1');
  url.hash=new URLSearchParams({room:ticket.room,key:ticket.key,expires:String(ticket.expires),code:ticket.code}).toString();return url.href;
}
export function parseTicket(text,base,now=Date.now()){
  let u;try{u=new URL(text);}catch{throw Error('請掃描電視 QR Code，或貼上完整配對連結。');}
  const expected=new URL('tv_control.html',base),p=new URLSearchParams(u.hash.slice(1));
  const allowedQuery=[...u.searchParams].every(([k,v])=>['openExternalBrowser','tvExternal'].includes(k)&&v==='1'&&u.searchParams.getAll(k).length===1);
  if(u.origin!==expected.origin||u.pathname!==expected.pathname||!allowedQuery||u.username||u.password||[...p.keys()].sort().join(',')!=='code,expires,key,room')throw Error('這不是本測試版的配對連結。');
  const t={room:p.get('room'),key:p.get('key'),expires:Number(p.get('expires')),code:p.get('code')};
  if(!idPattern.test(t.room)||!tokenPattern.test(t.key)||!/^\d{6}$/.test(t.code)||!Number.isSafeInteger(t.expires)||t.expires<=now||t.expires>now+TTL+10000)throw Error('配對碼已過期或格式不正確，請更新電視配對碼。');
  return t;
}
export function validHello(m){return m?.type==='hello'&&m.version===1&&tokenPattern.test(m.key)&&idPattern.test(m.controller)&&tokenPattern.test(m.resume);}
export function canJoin(m,room,holder,now){
  if(!validHello(m)||now>=room.hardExpires)return false;
  if(holder)return m.controller===holder.controller&&m.resume===holder.resume;
  return now<room.expires&&m.key===room.key;
}
export function validFrame(m){
  if(!m||m.type!=='frame'||!Number.isSafeInteger(m.seq)||m.seq<0||typeof m.view!=='object'||!m.view)return false;
  const v=m.view,count={BET_INIT:0,STAGE_1:3,STAGE_2:5,STAGE_3:6,SHOWDOWN:7,DOUBLE:7}[v.phase];
  if(count===undefined||v.game!=='7pk'||v.preview!==true||v.revision!==m.seq||!['random','formula'].includes(v.mode)||!Array.isArray(v.hand)||v.hand.length!==count)return false;
  if(!['credits','bet','totalBet','win','rounds','doubles'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)||v.bet<1||v.doubles>5)return false;
  if(v.hand.some((c,i)=>i===1&&v.phase.startsWith('STAGE_')?c!==null:!Number.isInteger(c)||c<0||c>53))return false;
  const visible=v.hand.filter(c=>c!==null);if(new Set(visible).size!==visible.length)return false;
  const keys=['game','preview','revision','phase','mode','credits','bet','totalBet','win','rounds','doubles','hand','result','doubleCard','doubleOutcome','formula','formulaRules'];
  if(Object.keys(v).some(k=>!keys.includes(k)))return false;
  if(v.doubleCard!==null&&(!Number.isInteger(v.doubleCard)||v.doubleCard<0||v.doubleCard>51))return false;
  if(v.result!==null){const r=v.result;if(!r||typeof r.name!=='string'||r.name.length>40||typeof r.id!=='string'||!Number.isSafeInteger(r.multiplier)||r.multiplier<0||!Array.isArray(r.indices)||r.indices.length!==5||new Set(r.indices).size!==5||r.indices.some(i=>!Number.isInteger(i)||i<0||i>6)||Object.keys(r).some(k=>!['id','name','multiplier','indices'].includes(k)))return false;}
  return true;
}
export function statusText(v){
  if(v.doubleOutcome==='tie')return '7 平手・請再猜一次';
  if(v.doubleOutcome==='lose')return '比倍未中・下一局再來';
  if(v.win>0)return v.doubleOutcome==='win'?'比倍成功！':`${v.result?.name||'中獎'}！`;
  return {BET_INIT:'準備好了・請按發牌',STAGE_1:'第 1 次決策・加注或繼續',STAGE_2:'第 2 次決策・加注或繼續',STAGE_3:'第 3 次決策・加注或繼續',SHOWDOWN:'本局結束・請按發牌',DOUBLE:'請選擇大或小'}[v.phase];
}
