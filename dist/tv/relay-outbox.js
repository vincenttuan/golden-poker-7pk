// 將同一輪／等待期間的顯示訊息合併成一筆寫入，保留順序與 4096 字元上限。
// 僅雙方宣告支援時打包；舊版仍使用原本單筆格式。
export function createRelayOutbox({write,canBatch=()=>false,onError=()=>{}}){
  const queue=[],waiters=[];let running=false,scheduled=false;
  function settle(){if(!running&&!queue.length)while(waiters.length)waiters.shift()();}
  async function drain(){
    scheduled=false;if(running)return;running=true;
    try{while(queue.length){
      const group=[queue.shift()];let payload=group[0];
      if(canBatch())while(queue.length&&group.length<16){
        const next='{"type":"relay-batch","messages":['+[...group,queue[0]].join(',')+']}';
        if(next.length>4096)break;group.push(queue.shift());payload=next;
      }
      await write(payload);
    }}catch(e){queue.length=0;onError(e);}finally{running=false;settle();}
  }
  return {
    send(message){const payload=JSON.stringify(message);if(payload.length>4096)throw Error('oversized');if(queue.length>=64)throw Error('backpressure');queue.push(payload);if(!running&&!scheduled){scheduled=true;queueMicrotask(drain);}},
    flush(){if(!running&&!queue.length)return Promise.resolve();return new Promise(resolve=>waiters.push(resolve));}
  };
}

export function relayMessages(payload){
  const message=JSON.parse(payload);
  if(message?.type!=='relay-batch')return [message];
  if(!Array.isArray(message.messages)||!message.messages.length||message.messages.length>16||message.messages.some(m=>!m||typeof m!=='object'||m.type==='relay-batch'))throw Error('invalid batch');
  return message.messages;
}
