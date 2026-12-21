export function googleAvatar(value){
  return typeof value==='string' && value.length<=2048 && /^https:\/\/[a-z0-9.-]+\.(googleusercontent|ggpht)\.com\//i.test(value) ? value : '';
}
export function leaderboardEntry(user,state){
  const name=String(user.displayName||'').trim().slice(0,40);
  return {name:name&&!name.includes('@')?name:'玩家',photoURL:googleAvatar(user.photoURL),credits:state.credits,revision:state.revision};
}
