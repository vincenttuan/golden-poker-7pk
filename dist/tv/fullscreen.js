// 遠端命令只表達目標狀態，重送不反覆切換；以瀏覽器實際狀態回報。
export function createFullscreenControl({doc=document,onState=()=>{},onBlocked=()=>{}}={}){
  let busy=false;
  const state=()=>({type:'fullscreen-state',active:!!doc.fullscreenElement,supported:!!doc.documentElement.requestFullscreen});
  const report=()=>onState(state());doc.addEventListener('fullscreenchange',report);
  async function set(enabled){
    if(typeof enabled!=='boolean'||busy)return;busy=true;
    try{if(enabled!==!!doc.fullscreenElement){if(enabled){if(!doc.documentElement.requestFullscreen)throw Error('unsupported');await doc.documentElement.requestFullscreen();}else await doc.exitFullscreen();}report();}
    catch{onBlocked(enabled);onState({...state(),blocked:true});}
    finally{busy=false;}
  }
  return {set,state};
}
