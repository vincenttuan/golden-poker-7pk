// 一般操作保留牌桌，只在等待超過門檻時顯示通知；狀態去重避免擋住牌面訊息。
export function createCloudStatus({send,schedule=setTimeout,cancel=clearTimeout,delay=1200}){
  let last=null,timer=null,target=null;
  function publish(status){if(last===status)return;if(send({type:'cloud-status',status}))last=status;}
  return {
    update(status,{hasBoard=false,frame=false}={}){
      if(target!==status){cancel(timer);timer=null;target=status;}
      // frame 本身會清除舊提示，不必再排一筆 ready。
      if(frame&&status==='ready'){last='ready';return;}
      if(status==='checking'&&hasBoard){if(last!=='checking'&&!timer)timer=schedule(()=>{timer=null;if(target==='checking')publish('checking');},delay);return;}
      publish(status);
    },
    reset(){cancel(timer);timer=null;target=null;last=null;}
  };
}
