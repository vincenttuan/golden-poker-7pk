import {mountLineHandoff} from './line-handoff.js?v=0.2.8';
if(!mountLineHandoff())import('./control.js?v=0.2.8').catch(()=>{document.getElementById('authStatus').textContent='控制台載入失敗，請重新整理。';});
