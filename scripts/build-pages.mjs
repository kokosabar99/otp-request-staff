import {build} from 'esbuild';
import {versionFrontend} from './version-frontend.mjs';
import {cp,mkdir,rm,writeFile} from 'node:fs/promises';
await rm('pages-dist',{recursive:true,force:true});await mkdir('pages-dist',{recursive:true});
await cp('public','pages-dist',{recursive:true});
const revision=await versionFrontend();
console.log('Frontend release:',revision);
await build({
 entryPoints:['server/worker.js'],
 bundle:true,
 format:'esm',
 // platform:node agar bare node modules (os, fs, net, etc) di-resolve ke external
 platform:'node',
 // workerd condition agar 'postgres' pakai src/cf.js (Cloudflare path)
 conditions:['workerd','browser'],
 target:'es2022',
 outfile:'pages-dist/_worker.js',
 minify:true,
 // node:* untuk nodejs_compat, cloudflare:sockets untuk postgres cf.js
 external:['node:*','cloudflare:sockets']
});
await writeFile('pages-dist/_routes.json',JSON.stringify({version:1,include:['/api/*'],exclude:[]}));
console.log('Cloudflare Pages build ready: pages-dist');
