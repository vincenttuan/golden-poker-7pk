// 僅快取可重建投影；不得用這個 store 存放帳戶、私牌、登入或扣款回執。
function projectionStore(path){
  if(!['/leaderboard','/monitorPlayers','/auditEvents'].includes(path))throw new Error('Projection path not allowed');
  let cache;try{cache=typeof CacheService==='undefined'?null:CacheService.getScriptCache();}catch{}
  const forceRead=new Set(),key=id=>'7pk-projection-v1:'+path+'/'+id;
  const drop=id=>{try{cache?.remove(key(id));}catch{}};
  const remember=(id,snapshot)=>{try{
    if(typeof snapshot.etag!=='string'||!snapshot.etag)return;
    const text=JSON.stringify({value:snapshot.value,etag:snapshot.etag,expiresAt:Date.now()+60000});
    // UTF-16 每字元最多 3 UTF-8 bytes，保守限長避免超過 Cache 100 KB。
    if(text.length<=30000)cache?.put(key(id),text,60);
  }catch{/* 快取提前失效／不可用時回退 GET，不影響 CAS。 */}};
  return {
    read:id=>{
      if(!forceRead.delete(id))try{
        const saved=JSON.parse(cache?.get(key(id))||'null');
        if(saved&&typeof saved.etag==='string'&&saved.etag&&saved.expiresAt>Date.now()&&saved.expiresAt<=Date.now()+60000&&Object.hasOwn(saved,'value')&&(saved.value===null||typeof saved.value==='object'&&!Array.isArray(saved.value)))return saved;
      }catch{}
      const snapshot=databaseRequest(path+'/'+id);remember(id,snapshot);return snapshot;
    },
    compareAndSet:(id,etag,value)=>{
      if(!etag)throw new Error('Projection ETag unavailable');
      try{
        const result=databaseRequest(path+'/'+id,'put',value,etag);drop(id);
        if(result.conflict){forceRead.add(id);return false;}
        remember(id,{value,etag:result.etag});return true;
      }catch(error){drop(id);forceRead.add(id);throw error;}
    }
  };
}
