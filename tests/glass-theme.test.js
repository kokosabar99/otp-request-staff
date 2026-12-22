import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8');
const themeVars=(css,theme)=>Object.fromEntries([...css.match(new RegExp(':root\\[data-theme="'+theme+'"\\] \\{([^}]+)\\}'))[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,8});/gi)].map(m=>[m[1],m[2]]));
function rgb(hex){const h=hex.slice(1);return h.length===3?[...h].map(x=>parseInt(x+x,16)):[0,2,4].map(i=>parseInt(h.slice(i,i+2),16));}
function luminance(c){return c.map(v=>{const k=v/255;return k<=.04045?k/12.92:((k+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
function mixed(fg,bg){const a=parseInt(fg.slice(7,9),16)/255;return rgb(fg).map((v,i)=>v*a+rgb(bg)[i]*(1-a));}
test('glass theme loads after existing desktop and mobile cascade; CSS parses cleanly',async()=>{
 const html=await read('index.html'),css=await read('glass.css');
 assert(html.indexOf('/glass.css')>html.indexOf('/mobile.css'));
 const compiled=await transform(css,{loader:'css',minify:true});
 assert.equal(compiled.warnings.length,0);
 assert(compiled.code.includes('backdrop-filter:blur'));
 assert(css.includes('prefers-reduced-transparency'));
});
for(const mode of ['light','dark'])test(mode+' glass palette keeps contrast above 4.5:1 for key text and controls',async()=>{
 const p=themeVars(await read('glass.css'),mode);
 const pairs=[['ink','surface'],['ink','surface2'],['muted','surface'],['muted','table-head'],['muted','table-stripe'],['muted','table-hover'],['gold','goldbg'],['green','greenbg'],['red','redbg'],['blue','bluebg'],['primary-ink','primary'],['active-ink','active-bg'],['disabled-ink','disabled-bg'],['ink','field'],['muted','field'],['muted','bg'],['gold','bg']];
 for(const [f,b] of pairs)assert(contrast(rgb(p[f]),rgb(p[b]))>=4.5,`${mode} ${f}/${b}`);
 const stops=mode==='light'?['#a3c2d2','#b5b3d1','#c9d5df','#a9bdd0','#afc8c7','#b5c5d2','#bdcbd6','#a9becd']:['#284e68','#413561','#203f59','#234a50','#111d31','#14243d','#182c44'];
 for(const base of stops)for(const surface of ['glass-top','glass-bottom','chrome'])for(const f of ['ink','muted','gold'])
  assert(contrast(rgb(p[f]),mixed(p[surface],base))>=4.5,`${mode} ${f}/${surface} on ${base}`);
});

test('light surfaces use subdued blue-gray colors and keep roster tables within the available width',async()=>{
 const css=await read('glass.css'),p=themeVars(css,'light');
 assert(luminance(rgb(p.surface))<0.78);
 assert(luminance(rgb(p.bg))<0.62);
 assert.match(css,/\.fit-roster table\{width:100%;min-width:0;max-width:100%;table-layout:fixed/);
 assert.match(css,/\.fit-roster tbody tr\{display:grid/);
});

test('roster names stay on one line and light mode uses opaque, unblurred content surfaces',async()=>{
 const css=await read('glass.css'),p=themeVars(css,'light');
 for(const surface of ['glass-top','glass-bottom','chrome'])assert(p[surface].endsWith('ff'),surface);
 assert.match(css,/\.fit-roster td:first-child strong\{white-space:nowrap;overflow-wrap:normal/);
 assert.match(css,/\.header-right \.icon-btn\{\s*display:inline-grid;place-items:center;flex:none;padding:0/);
 assert.match(css,/:root\[data-theme="light"\][^{]*\.app-chrome[^{}]*\{\s*backdrop-filter:none;-webkit-backdrop-filter:none/);
});

test('desktop queue stays centered between the shift panels and small screens show it first',async()=>{
 const css=await read('glass.css');
 const desktop=css.slice(css.indexOf('@media(min-width:1101px){'),css.indexOf('@media(min-width:901px) and (max-width:1100px){'));
 assert.match(desktop,/\.dashboard-grid>\.card:first-child\{grid-column:1;grid-row:1\}/);
 assert.match(desktop,/\.dashboard-grid>\.stack\{grid-column:2;grid-row:1/);
 assert.match(desktop,/\.dashboard-grid>\.card:last-child\{grid-column:3;grid-row:1\}/);
 const small=css.slice(css.indexOf('@media(min-width:901px) and (max-width:1100px){'),css.indexOf('@media(min-width:621px){'));
 assert.match(small,/\.dashboard-grid>\.stack\{grid-column:1\/-1;grid-row:1/);
 assert.match(small,/\.dashboard-grid>\.stack\{grid-column:1;grid-row:1/);
});
