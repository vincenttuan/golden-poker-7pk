import {PAYTABLE} from '../engine.js';
import {cardMarkup} from '../cards.js';
import {statusText} from './protocol.js';
import {createDoubleRenderer} from './double-ui.js?v=1.0.1';
let doubleRenderer;
let doublePulse=()=>{};
export const setDoublePulse=fn=>{doublePulse=fn;};
export const $=id=>document.getElementById(id);
export const number=n=>n.toLocaleString('en-US');
export function renderMeters(v){for(const k of ['credits','totalBet','win'])$(k).textContent=number(v[k]);$('stage').textContent=statusText(v);}
export function renderTV(v){
  doubleRenderer??=createDoubleRenderer({row:$('tvStageRow'),small:$('smallLamp'),big:$('bigLamp'),caption:$('doubleCaption'),rule:$('doubleRule'),onPulse:side=>doublePulse(side)});doubleRenderer(v);
  renderMeters(v);$('tvBet').textContent=number(v.bet);$('tvBetLabel').textContent=v.phase==='BET_INIT'||v.phase==='SHOWDOWN'&&v.win===0?'底注 · 下局':'底注 · 本局';$('modeBadge').textContent=v.mode==='formula'?'傳統帶牌':'隨機發牌';
  $('paytable').replaceChildren(...PAYTABLE.map(p=>{const span=document.createElement('span');span.textContent=`${p.name} ×${p.multiplier}`;span.classList.toggle('lit',v.result?.id===p.id);return span;}));
  $('cards').replaceChildren(...Array.from({length:7},(_,i)=>{
    const slot=document.createElement('div'),card=v.hand[i],open=Number.isInteger(card),done=['SHOWDOWN','DOUBLE'].includes(v.phase),chosen=done&&v.result?.indices.includes(i);
    slot.className='card-slot'+(chosen?' best':done?' unused':'');
    const num=document.createElement('span');num.className='card-position';num.textContent=i+1;
    const face=document.createElement('template');face.innerHTML=cardMarkup(card,{back:!open});
    const label=document.createElement('span');label.className='card-label';label.textContent=chosen?'最佳':done?'未採用':i===1&&v.hand.length?'暗牌':open?'已發':'待發';
    slot.append(num,face.content,label);return slot;
  }));
  const step={STAGE_1:0,STAGE_2:1,STAGE_3:2,SHOWDOWN:3,DOUBLE:3}[v.phase];
  document.querySelectorAll('.steps span').forEach((el,i)=>el.classList.toggle('active',i===step));
  $('round').textContent=`局數 ${v.rounds}`;
  $('prompt').textContent=v.win>0?(v.doubles>=5?'已完成 5 關・請收分':'手機選擇：收分／小／大'):'請使用手機按鍵操作';
  $('doubleResult').textContent=v.doubleCard!==null?`比倍 ${['♠','♥','♣','♦'][Math.floor(v.doubleCard/13)]}${({14:'A',13:'K',12:'Q',11:'J'}[v.doubleCard%13+2]||v.doubleCard%13+2)} · ${v.doubleOutcome==='win'?'猜中':v.doubleOutcome==='tie'?'平手':'未中'}`:'';
}
