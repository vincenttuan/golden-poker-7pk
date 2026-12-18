// 只依已公開的牌局畫面決定燈號，不產生牌張或更改比倍結果。
export function doubleDisplay(v){
  const settled=['SHOWDOWN','DOUBLE'].includes(v.phase),outcome=settled?v.doubleOutcome:null;
  const visible=settled&&(v.win>0||!!outcome),canGuess=visible&&v.win>0&&v.doubles<5;
  const card=Number.isInteger(v.doubleCard)?v.doubleCard:null,rank=card===null?null:card%13+2;
  const side=rank===null||rank===7?null:rank===14||rank<=6?'small':'big';
  const label=card===null?'':`${['♠','♥','♣','♦'][Math.floor(card/13)]}${({14:'A',13:'K',12:'Q',11:'J'}[rank]||rank)}`;
  const result=outcome?`開出 ${label} · ${rank===7?'7 平手':side==='small'?'小':'大'} · ${outcome==='win'?'猜中，獎分翻倍':outcome==='lose'?'未中':'獎分保留'}`:'';
  const hint=!visible?'':v.win===0?'本次比倍結束，手機按「發牌」再來':v.doubles>=5?'已完成 5 關，請在手機按「收分」':`第 ${v.doubles+1}／5 關 · 手機按「小／大」，或按「收分」`;
  return {visible,canGuess,side,outcome,result,hint,key:`${v.rounds}:${v.doubles}:${card}:${outcome}`};
}

export function createDoubleRenderer({row,small,big,caption,rule,onPulse=()=>{},setTimer=setTimeout,clearTimer=clearTimeout,setPulse=setInterval,clearPulse=clearInterval}){
  let previous=null,timer=null,pulse=null;
  const stopPulse=()=>{clearPulse(pulse);pulse=null;small.classList.remove('lamp-on');big.classList.remove('lamp-on');};
  return v=>{
    const d=doubleDisplay(v),changed=d.key!==previous;previous=d.key;
    row.classList.toggle('double-visible',d.visible);small.hidden=big.hidden=caption.hidden=rule.hidden=!d.visible;
    caption.textContent=d.result||'DOUBLE UP · 贏分可以繼續比倍';rule.textContent=d.hint+(d.canGuess?' · 7 平手重猜':'');
    if(!d.visible){clearTimer(timer);timer=null;stopPulse();row.classList.remove('double-waiting');small.classList.remove('revealed');big.classList.remove('revealed');return;}
    if(!changed)return;clearTimer(timer);timer=null;stopPulse();row.classList.remove('double-waiting');
    small.classList.toggle('revealed',!!d.outcome&&d.side==='small');big.classList.toggle('revealed',!!d.outcome&&d.side==='big');
    // 結果先定燈 1.8 秒，再恢復左右交替；重複同步不能重播或延長結果動畫。
    const wait=()=>{small.classList.remove('revealed');big.classList.remove('revealed');row.classList.add('double-waiting');timer=null;let low=true;
      // 單一時鐘同時切燈與發聲，避免 CSS 動畫和音效各跑各的。
      const tick=()=>{small.classList.toggle('lamp-on',low);big.classList.toggle('lamp-on',!low);onPulse(low?'small':'big');low=!low;};tick();pulse=setPulse(tick,800);
    };
    if(d.canGuess){if(d.outcome)timer=setTimer(wait,1800);else wait();}
  };
}
