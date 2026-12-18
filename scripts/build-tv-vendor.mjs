import {readFile,writeFile,copyFile,mkdir,readdir} from 'node:fs/promises';
const root=new URL('../',import.meta.url),source=new URL('scripts/tv-preview-vendor/node_modules/',root),dest=new URL('dist/tv-preview/vendor/',root);
await mkdir(dest,{recursive:true});
for(const [from,to] of [['peerjs/dist/peerjs.min.js','peerjs.min.js'],['qrcode-generator/dist/qrcode.js','qrcode.js'],['jsqr/dist/jsQR.js','jsQR.js']])await copyFile(new URL(from,source),new URL(to,dest));
let notices='Vendored, pinned browser dependencies. Rebuild: npm ci --ignore-scripts --prefix scripts/tv-preview-vendor; node scripts/build-tv-vendor.mjs\n\n';
async function collect(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const u=new URL(entry.name+(entry.isDirectory()?'/':''),dir);if(entry.isDirectory()){if(entry.name!=='.bin')await collect(u);}else if(/^licen[sc]e(?:\..*)?$/i.test(entry.name))notices+='\n--- '+u.href.slice(source.href.length)+' ---\n'+await readFile(u,'utf8')+'\n';}}
await collect(source);notices+='\nqrcode-generator 2.0.4: Copyright (c) 2009 Kazuhiko Arase. MIT license, as stated in qrcode.js.\n';
await writeFile(new URL('LICENSES.txt',dest),notices);
