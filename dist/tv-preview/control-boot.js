import {mountLineHandoff} from '../line-browser.js?v=2.1.3';
if(!mountLineHandoff())import('./control.js?v=0.1.1').catch(()=>{document.getElementById('authStatus').textContent='控制台載入失敗，請重新整理。';});
