import {mountLineHandoff} from './line-handoff.js?v=1.0.0';
if(!mountLineHandoff())import('./control.js?v=1.0.0-release').catch(()=>{document.getElementById('authStatus').textContent='控制台載入失敗，請重新整理。';});
