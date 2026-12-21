import {build} from 'esbuild';
import {cp,mkdir,rm,writeFile} from 'node:fs/promises';
await rm('pages-dist',{recursive:true,force:true});await mkdir('pages-dist',{recursive:true});
await cp('public','pages-dist',{recursive:true});
await build({entryPoints:['server/worker.js'],bundle:true,format:'esm',platform:'node',conditions:['workerd','worker','browser'],target:'es2022',outfile:'pages-dist/_worker.js',minify:true,banner:{js:"import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"},external:['node:*','cloudflare:*','pg-native']});
await writeFile('pages-dist/_routes.json',JSON.stringify({version:1,include:['/api/*'],exclude:[]}));
console.log('Cloudflare Pages build ready: pages-dist');
