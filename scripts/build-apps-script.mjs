import {readFile,mkdir,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const sources=await Promise.all(['dist/engine.js','dist/challenge.js','server/deal-control.js','server/projection-equality.js','server/monitor.js','server/game.js','dist/leaderboard-entry.js','server/leaderboard.js','server/usage-advisory.js','server/quota-fetch.js','server/projection-store.js','server/quota-runtime.js','server/rate-config.js','server/apps-script-adapter.js'].map(p=>readFile(new URL(p,root),'utf8')));
await mkdir(new URL('apps-script/',root),{recursive:true});
await writeFile(new URL('apps-script/Code.gs',root),'// Generated; edit server sources, then run node scripts/build-apps-script.mjs\n'+sources.map(s=>s.replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')).join('\n'));
