import {readFile,writeFile} from 'node:fs/promises';
const root=new URL('../dist/',import.meta.url),names=['engine','game-service','secure-service','service-config','sound','cards','collection','leaderboard','cheat-sheet','ui'];
let bundle='const modules={};\n';
for(const name of names){
 let code=await readFile(new URL(name+'.js',root),'utf8');
 const exports=[...code.matchAll(/export\s+(?:async\s+)?(?:function|class|const|let)\s+(\w+)/g)].map(m=>m[1]);
 code=code.replace(/import\s*\{([^}]+)\}\s*from\s*'\.\/([^']+)\.js(?:\?v=[^']+)?';/g,(_,bindings,source)=>`const {${bindings}}=modules[${JSON.stringify(source)}];`);
 code=code.replace(/export\s+(?=(?:async\s+)?(?:function|class|const|let)\s)/g,'');
 bundle+=`modules[${JSON.stringify(name)}]=(()=>{\n${code}\nreturn {${exports.join(',')}};})();\n`;
}
let html=await readFile(new URL('index.html',root),'utf8');
html=html.replace('<html lang="zh-Hant">','<html lang="zh-Hant" data-standalone="true">');
for(const name of ['style','theme-7pk']){const css=await readFile(new URL(name+'.css',root),'utf8');html=html.replace(new RegExp(`<link rel="stylesheet" href="${name}\\.css[^\"]*">`),()=>`<style>\n${css}\n</style>`);}
html=html.replace(/<script type="module" src="ui\.js[^\"]*"><\/script>/,()=>`<script type="module">\n${bundle.replaceAll('</script','<\\/script')}\n</script>`);
if(/<script[^>]+src=|<link[^>]+rel="stylesheet"/.test(html)||!html.includes('const modules={}'))throw new Error('Standalone bundling incomplete');
await writeFile(new URL('golden-poker-7pk-standalone.html',root),html);
console.log('Built complete offline HTML:',Buffer.byteLength(html),'bytes');
