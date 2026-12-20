let installPrompt=null,started=false;
export async function installPwa(){
 if(window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone)return 'installed';
 if(!installPrompt)return 'manual';const prompt=installPrompt;installPrompt=null;await prompt.prompt();return (await prompt.userChoice).outcome;
}
export function setupPwa(){
 if(started)return;started=true;
 const viewport=()=>{const height=window.visualViewport?.height||window.innerHeight;document.documentElement.style.setProperty('--app-height',height+'px');document.documentElement.classList.toggle('keyboard-open',window.innerHeight-height>150);};
 viewport();window.addEventListener('resize',viewport);window.visualViewport?.addEventListener('resize',viewport);
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;});window.addEventListener('appinstalled',()=>{installPrompt=null;});
 if('serviceWorker'in navigator&&window.isSecureContext){const register=()=>navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{});if(document.readyState==='complete')register();else window.addEventListener('load',register,{once:true});}
}
if(typeof window!=='undefined'&&typeof document!=='undefined')setupPwa();
