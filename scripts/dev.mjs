import { spawn } from 'node:child_process';
const args=process.argv.slice(2);const value=(name,fallback)=>{const i=args.indexOf(name);return i<0?fallback:args[i+1]};
const host=value('--host','127.0.0.1'),port=value('--port','8787');
const child=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--ip',host,'--port',port],{stdio:'inherit'});
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal));child.on('exit',code=>process.exit(code??0));
