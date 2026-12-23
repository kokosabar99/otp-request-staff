import {test} from 'node:test';
import vm from 'node:vm';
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
for(const mode of ['dark'])test(mode+' glass palette keeps contrast above 4.5:1 for key text and controls',async()=>{
 const p=themeVars(await read('glass.css'),mode);
 const pairs=[['ink','surface'],['ink','surface2'],['muted','surface'],['muted','table-head'],['muted','table-stripe'],['muted','table-hover'],['gold','goldbg'],['green','greenbg'],['red','redbg'],['blue','bluebg'],['primary-ink','primary'],['active-ink','active-bg'],['disabled-ink','disabled-bg'],['ink','field'],['muted','field'],['muted','bg'],['gold','bg']];
 for(const [f,b] of pairs)assert(contrast(rgb(p[f]),rgb(p[b]))>=4.5,`${mode} ${f}/${b}`);
 const stops=['#284e68','#413561','#203f59','#234a50','#111d31','#14243d','#182c44'];
 for(const base of stops)for(const surface of ['glass-top','glass-bottom','chrome'])for(const f of ['ink','muted','gold'])
  assert(contrast(rgb(p[f]),mixed(p[surface],base))>=4.5,`${mode} ${f}/${surface} on ${base}`);
});

test('dark-only startup ignores old light preferences and removes the mode switch and light CSS',async()=>{
 const [html,app,style,glass,seasonal,offline,manifest,sw]=await Promise.all(['index.html','app.js','style.css','glass.css','seasonal-themes.css','offline.html','manifest.webmanifest','sw.js'].map(read));
 assert.match(html,/<html[^>]+data-theme="dark"/);
 assert.match(html,/<meta name="color-scheme" content="dark">/);
 assert(!html.includes("getItem('wdbos-theme')"));
 assert(html.includes("getItem('otp-public-appearance-v1')"));
 assert(!app.includes('themeBtn')&&!app.includes('data-action="theme"')&&!app.includes("case'theme'"));
 assert(!app.includes("getItem('wdbos-theme')"));
 for(const css of [style,glass,seasonal]){
  assert(!css.includes('[data-theme="light"]')&&!css.includes('color-scheme:light'));
  assert.equal((await transform(css,{loader:'css',minify:true})).warnings.length,0);
 }
 assert(glass.includes('color-scheme:dark')&&!seasonal.includes('--fest-light-'));
 assert(offline.includes('data-theme="dark"')&&offline.includes('background:#111d31'));
 assert.equal(JSON.parse(manifest).theme_color,'#141a1d');
 assert.equal(JSON.parse(manifest).background_color,'#141a1d');
 assert(sw.includes('otp-request-offline-v2'));
});
test('dark surfaces keep roster tables within the available width and header buttons centered',async()=>{
 const css=await read('glass.css'),p=themeVars(css,'dark');
 assert(luminance(rgb(p.surface))<0.1);
 assert.match(css,/\.fit-roster table\{width:100%;min-width:0;max-width:100%;table-layout:fixed/);
 assert.match(css,/\.fit-roster tbody tr\{display:grid/);
 assert.match(css,/\.fit-roster td:first-child strong\{white-space:nowrap;overflow-wrap:normal/);
 assert.match(css,/\.header-right \.icon-btn\{\s*display:inline-grid;place-items:center;flex:none;padding:0/);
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

test('six seasonal CSS palettes have contrast-safe text, decorative-only animation and reduced-motion support',async()=>{
 const css=await read('seasonal-themes.css'),html=await read('index.html');
 assert(html.indexOf('/seasonal-themes.css')>html.indexOf('/glass.css'));
 const compiled=await transform(css,{loader:'css',minify:true});assert.equal(compiled.warnings.length,0);
 for(const id of ['christmas','new-year','lunar-new-year','eid','independence','classic','custom'])assert(css.includes('[data-seasonal-theme="'+id+'"]'));
 for(const id of ['christmas','new-year','lunar-new-year','eid','independence']){
  const block=css.match(new RegExp('\\[data-seasonal-theme="'+id+'"\\]\\{([^}]+)\\}'))[1];
  const vars=Object.fromEntries([...block.matchAll(/--fest-([\w-]+):\s*(#[0-9a-f]{6});/gi)].map(m=>[m[1],m[2]]));
  for(const fg of ['#f6f4ef','#e2dfdc',vars.accent])for(const bg of [vars['dark-panel'],vars['dark-mid']])assert(contrast(rgb(fg),rgb(bg))>=4.5,id+' dark');
  assert(contrast(rgb('#28251f'),rgb(vars.accent))>=4.5,id+' button');
 }
 assert.match(css,/\.season-effects\{[^}]*pointer-events:none;z-index:0/);
 assert.match(css,/prefers-reduced-motion:reduce\)\{\.season-effects \*\{animation:none!important/);
 assert.match(css,/#app\{position:relative;z-index:1\}/);
 for(const key of ['fest-snowfall','fest-santa-wave','fest-lantern-swing','fest-firework','fest-rocket','fest-flag-wave','fest-float'])assert(css.includes('@keyframes '+key));
 assert(css.includes('.background-preview:not([data-seasonal-theme="custom"]){padding-top:156px}'));
 assert(css.includes('#seasonal-strip:not([hidden]){display:block;position:relative'));
 assert(css.includes('/assets/seasonal-premium.webp'));
 assert(css.includes('data-premium-art="ready"'));
 for(const key of ['premium-santa','premium-sway','premium-burst','premium-moon','premium-flag-ripple','premium-crystal'])assert(css.includes('@keyframes '+key));
 for(const [art,animation] of Object.entries({santa:'premium-santa',tree:'premium-tree',lantern:'premium-sway',ketupat:'premium-sway',moon:'premium-moon',fireworks:'premium-burst',ribbon:'premium-ribbon',crystal:'premium-crystal'})){
  const selector='.scene-ornament>span.premium-art-'+art+'{animation-name:'+animation;
  assert(css.includes(selector),'specific premium animation: '+art);
 }
 assert(css.includes('.scene-ornament>span.premium-art-flag{background-image:none;animation:none'));
 const atlas=await readFile(new URL('../public/assets/seasonal-premium.webp',import.meta.url));
 assert.equal(atlas.subarray(0,4).toString(),'RIFF');
 assert.equal(atlas.subarray(8,12).toString(),'WEBP');
 assert(atlas.length<380*1024,'one optimized static atlas');
 assert(!css.includes('http://')&&!css.includes('https://'));
});

test('hidden toast is truly invisible rather than translated into the mobile navigation',async()=>{
 const css=await read('style.css'),mobile=await read('mobile.css');
 const idle=css.match(/#toast\{([^}]+)\}/)[1],visible=css.match(/#toast\.show\{([^}]+)\}/)[1];
 assert.match(idle,/visibility:hidden/);assert.match(idle,/opacity:0/);assert.match(idle,/pointer-events:none/);
 assert.match(visible,/visibility:visible/);assert.match(visible,/opacity:1/);
 assert.match(mobile,/#toast\{[^}]*bottom:calc\(90px \+ env\(safe-area-inset-bottom,0px\)\)/);
});

test('auth decoration stays in separate stage and mobile strip and respects reduced motion',async()=>{
 const css=await read('seasonal-themes.css');
 const compiled=await transform(css,{loader:'css',minify:true});assert.equal(compiled.warnings.length,0);
 assert.match(css,/#auth-stage-effects\{inset:0;overflow:hidden\}/);
 assert.match(css,/#auth-mini-scene:not\(\[hidden\]\)\{display:block;position:relative/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\s*\.auth-stage \.auth-emblem img/);
});

test('prepaint startup restores only trusted public themes before external stylesheet requests',async()=>{
 const html=await read('index.html');
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 assert(html.indexOf('<script>')<html.indexOf('href="/style.css'));
 assert(html.includes('data-theme-loading')&&html.includes(':not([data-seasonal-theme]) body{background:#141a1d'));
 for(const value of [{preset:'christmas',opacity:80,brightness:90},{preset:'eid'},{preset:'classic'},{preset:'light'},{preset:'custom',mediaId:'secret'},{preset:'__proto__'},null]){
  const meta={content:'#141a1d'},root={dataset:{theme:'dark'},style:{setProperty(){}}};
  vm.runInNewContext(script,{localStorage:{getItem:()=>JSON.stringify(value)},document:{documentElement:root,querySelector:()=>meta}});
  assert.equal(root.dataset.theme,'dark');
  if(['christmas','eid','classic'].includes(value?.preset)){assert.equal(root.dataset.seasonalTheme,value.preset);assert.notEqual(meta.content,'#141a1d');}
  else {assert.equal(root.dataset.seasonalTheme,undefined);assert.equal(meta.content,'#141a1d');}
 }
});

test('circle glyphs align to the center and attendance colors remain legible',async()=>{
 const css=await read('glass.css');
 assert.match(css,/\.metric-icon,\.account-icon,\.shift-symbol,\.empty-icon,\.icon-btn\)\{\s*box-sizing:border-box;flex-shrink:0;aspect-ratio:1;place-items:center/);
 assert.match(css,/\.icon-btn\)>svg\{\s*display:block;flex:none;margin:0;align-self:center;justify-self:center/);
 for(const status of ['danger','success']){
  const m=css.match(new RegExp('\\.shift-attendance-table \\.pill\\.'+status+'\\{\\s*background:(#[0-9a-f]{6});color:(#[0-9a-f]{6});'));
  assert(m);assert(contrast(rgb(m[1]),rgb(m[2]))>=4.5);
 }
});

test('attendance clock is centered and compact at desktop and mobile widths',async()=>{
 const css=await read('glass.css');
 assert.match(css,/\.attendance-current-clock\{\s*display:grid;justify-items:center;text-align:center/);
 assert.match(css,/\.attendance-clock-time\{\s*display:flex;justify-content:center;align-items:center/);
 assert.match(css,/font-size:clamp\(25px,5vw,32px\)/);
});

test('workspace and attendance clocks center the numeric time under the date without a visible WIB badge',async()=>{
 const css=await read('glass.css'),app=await read('app.js');
 assert.match(css,/\.workspace-clock\{\s*grid-area:clock;justify-self:end;min-width:0;text-align:center/);
 assert.match(css,/\.workspace-clock-time\{\s*display:flex;justify-content:center;align-items:center/);
 assert.doesNotMatch(app,/workspace-clock-zone/);
 assert.doesNotMatch(css,/workspace-clock-zone/);
});
