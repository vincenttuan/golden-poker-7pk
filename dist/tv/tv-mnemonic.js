// 口訣只屬於顯示設定，不改牌局。TV 回報實際狀態，重送相同指令不反覆切換。
export function createTVMnemonic({button,panel,header,onState=()=>{}}){
  let available=false,visible=false;
  const state=()=>({type:'mnemonic-state',available,visible});
  function render(){
    button.hidden=!available;panel.hidden=!visible;
    button.textContent=visible?'隱藏口訣':'顯示口訣';
    button.setAttribute('aria-expanded',String(visible));
    header.classList.toggle('mnemonic-open',visible);
  }
  function set(enabled){visible=available&&enabled===true;render();onState(state());}
  function update(mode){const next=mode==='formula',changed=next!==available;available=next;if(!available)visible=false;render();if(changed)onState(state());}
  button.onclick=()=>set(!visible);render();
  return {state,set,update};
}

// 手機等待 TV 確認；斷線、舊版本、純隨機模式均不假裝切換成功。
export function createRemoteMnemonic({button,status,send,onPress=()=>{},schedule=setTimeout,cancel=clearTimeout}){
  let connected=false,formula=false,known=false,available=false,visible=false,pending=false,timer;
  function render(){
    button.hidden=!formula;status.hidden=!formula;
    button.disabled=!connected||!known||!available||pending;
    button.textContent=visible?'隱藏電視口訣':'顯示電視口訣';
    button.setAttribute('aria-pressed',String(visible));
  }
  function receive(s){
    if(!connected||!s||typeof s.available!=='boolean'||typeof s.visible!=='boolean')return;
    known=true;available=s.available;visible=available&&s.visible;pending=false;cancel(timer);render();
    status.textContent=visible?'電視口訣已顯示':'電視口訣已隱藏';
  }
  function update(s){
    connected=s.connected;formula=s.mode==='formula';
    if(!connected){known=false;pending=false;visible=false;cancel(timer);status.textContent='連接電視後可控制口訣。';}
    render();
  }
  button.onclick=()=>{
    if(button.disabled)return;onPress();pending=true;render();status.textContent='正在通知電視…';
    timer=schedule(()=>{pending=false;render();status.textContent='尚未收到電視確認，請檢查連線後重試。';},5000);
    if(!send({type:'mnemonic',enabled:!visible})){cancel(timer);pending=false;render();status.textContent='尚未連上電視，請重新連線。';}
  };
  render();return {receive,update};
}
