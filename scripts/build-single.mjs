import {writeFile} from 'node:fs/promises';
// 舊單機入口統一導向正式雲端版；不匯入瀏覽器積分。
const html=`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=https://vincenttuan.github.io/golden-poker-7pk/"><title>金撲克 7PK 雲端版</title><p>7PK 已統一為雲端版。<a href="https://vincenttuan.github.io/golden-poker-7pk/">前往遊戲</a>，Google 登入後接續雲端牌局；新帳號 500 分，每日 150 分。</p></html>`;
await writeFile(new URL('../dist/golden-poker-7pk-standalone.html',import.meta.url),html);
console.log('Built legacy entry redirect to cloud edition');
