import {parseTicket} from './protocol.js?v=1.0.1';
const KEY='7pk-tv-cloud-pending-scan-v1';
// 掃碼資訊只在此分頁暫存至原有效期限；Google 登入／重新載入後可接續，不延長配對效期。
export function capturePairingEntry({href,storage,now=Date.now()}){
  const clear=()=>{try{storage?.removeItem(KEY);}catch{}};
  let link=null;
  try{link=new URL(href).hash?href:storage?.getItem(KEY);if(!link)return {link:null,clear};
    const ticket=parseTicket(link,href,now);try{storage?.setItem(KEY,link);}catch{}
    return {link,code:ticket.code,clear};
  }catch(e){clear();return {link:null,error:e.message,clear};}
}
