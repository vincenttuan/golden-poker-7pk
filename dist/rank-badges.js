import {challengeTiers} from './challenge.js?v=2';

// 圖案是固定的 SVG 路徑。名稱與分級門檻直接沿用遊戲定義。
const symbols=[
 '<path d="M12 21v-5C6 16 3 13 3 7c6 0 9 3 9 9 0-8 3-12 10-13 0 7-3 11-10 12" fill="currentColor"/><path d="M12 21v-6" stroke="currentColor" stroke-width="2"/>',
 '<path fill="currentColor" d="M12 1.5C9 6 2.5 9 2.5 14a5 5 0 0 0 8.4 3.5Q10.5 20 8 22h8q-2.5-2-2.9-4.5A5 5 0 0 0 21.5 14C21.5 9 15 6 12 1.5Z"/><path d="m12 8 2 4-2 3-2-3Z" fill="#133328"/>',
 '<path fill="currentColor" d="m12 1 3.2 6.9L23 9l-5.7 5.4 1.5 7.5L12 18l-6.8 3.9 1.5-7.5L1 9l7.8-1.1Z"/><path fill="#15362d" d="m12 8 2.7 4-2.7 3.5L9.3 12Z"/>',
 '<path fill="currentColor" d="m1 6 6.5 5L12 2l4.5 9L23 6l-3 11H4ZM4 19h16v2H4Z"/><path fill="#3a2810" d="m12 9 2 3-2 3-2-3Z"/>',
 '<path fill="currentColor" d="M0 5q3 2 7 2L6 9 1 8Zm1 5 5 1 1 2-4-1Zm23-5q-3 2-7 2l1 2 5-1Zm-1 5-5 1-1 2 4-1ZM4 14l4 1 1 2-3-1Zm16 0-4 1-1 2 3-1Z"/><path fill="#ffe297" d="m6 8 4 3 2-6 2 6 4-3-3 9H9ZM9 19h6l-3 3Z"/><path d="m12 0 2 2.5L12 5l-2-2.5Z" fill="currentColor"/>'
];
export const ranks=[[0,'新手','0'],...challengeTiers.map(([min,,title,start])=>[min,title,start])];
export function rankIndex(credits){
 for(let i=ranks.length-1;i>0;i--)if(credits>=ranks[i][0])return i;
 return 0;
}
export function rankBadge(doc,index){
 const node=doc.createElement('span');
 node.className='rank-badge rank-'+index;
 node.innerHTML='<svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24">'+symbols[index]+'</svg>'+ranks[index][1];
 return node;
}
export function addRankGuide(doc,status){
 const guide=doc.createElement('details'),summary=doc.createElement('summary'),list=doc.createElement('dl');
 guide.className='rank-guide';summary.textContent='位階說明';
 const note=doc.createElement('p');
 note.textContent='位階隨積分升降，不含未收得分。';
 ranks.forEach(([,,start],i)=>{
  const dt=doc.createElement('dt'),dd=doc.createElement('dd'),next=ranks[i+1];
  dt.append(rankBadge(doc,i));
  dd.textContent=next?(i?start+' 起，':'')+'未滿 '+next[2]:start+' 以上';
  list.append(dt,dd);
 });
 guide.append(summary,list,note);
 status.after(guide);
}
