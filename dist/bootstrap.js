import {mountLineHandoff} from './line-browser.js?v=2.1.3';

// LINE 僅啟動外部瀏覽器引導；離開 LINE 後才載入遊戲與 Google 登入。
if (!mountLineHandoff()) await import('./ui.js?v=2.1.5');
