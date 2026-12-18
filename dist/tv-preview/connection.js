export function connectionFailure(kind){
  return ({'peer-unavailable':'找不到電視：請在 TV 更新配對碼後重新掃描。',
    'network':'配對服務連線失敗，請檢查網路後重試。',
    'browser-incompatible':'瀏覽器不支援裝置連線，請使用最新版 Safari 或 Chrome。',
    'webrtc':'雲端通道建立失敗，請按重新連線；若持續失敗請回報此訊息。',
    'timeout':'連線逾時：雲端連線未能完成。請確認 TV 仍開啟，按重新連線再試。',
    'closed':'電視連線中斷，試玩進度已保留。',
    'disconnected':'配對服務已斷線，請按重新連線。',
    'config':'無法準備跨網路連線，請重新整理兩端頁面。'})[kind]||'連線失敗，請重新連線。';
}

// 所有失敗走同一出口：取消計時器、銷毀舊連線，晚到事件不能解除新連線的鎖定。
export function openControlLink({PeerCtor,room,hello,onStatus,onMessage,onFailure,config=async()=>({}),
  relayOnly=false,setTimer=setTimeout,clearTimer=clearTimeout,timeoutMs=35000}){
  let peer,channel,timer,stopped=false,accepted=false,started=false;
  const close=()=>{if(stopped)return;stopped=true;clearTimer(timer);try{channel?.close();}catch{}try{peer?.destroy();}catch{}};
  const fail=kind=>{if(stopped)return;close();onFailure(connectionFailure(kind));};
  const report=text=>{if(!stopped)onStatus(text);};
  return {
    get open(){return !stopped&&!!channel?.open;},
    send(message){if(stopped||!channel?.open)return false;try{channel.send(message);return true;}catch{fail('closed');return false;}},
    flush(){return channel?.flush?.()??Promise.resolve();},
    close,destroy:close,
    async start(){
      if(started||stopped)return;started=true;
      timer=setTimer(()=>fail('timeout'),timeoutMs);report('正在準備跨網路連線…');
      let rtc;try{rtc=await config({relayOnly});}catch{fail('config');return;}if(stopped)return;
      try{peer=new PeerCtor(undefined,{debug:0,config:rtc});}catch{fail('browser-incompatible');return;}
      report('正在連接配對服務…');
      peer.on('error',error=>fail(error.type));peer.on('disconnected',()=>{if(!accepted)fail('disconnected');});
      peer.on('open',()=>{
        if(stopped||channel)return;report('已找到配對服務，正在建立電視通道（含雲端同步）…');
        try{channel=peer.connect('7pk-tv-'+room,{reliable:true,serialization:'json'});}catch{fail('webrtc');return;}
        channel.on('open',()=>{if(stopped)return;report('雲端通道已建立，正在確認配對碼…');try{channel.send(hello);}catch{fail('closed');}});
        channel.on('data',message=>{
          if(stopped||!message||typeof message!=='object')return;
          if(message.type==='accepted'){accepted=true;clearTimer(timer);report('配對成功，正在同步牌面…');}
          onMessage(message);
        });
        channel.on('close',()=>fail('closed'));channel.on('error',e=>fail(e?.type==='pair-denied'?'peer-unavailable':'network'));
      });
    }
  };
}
