// Delegation survives table, modal and navigation re-renders.
export function installButtonFeedback(document,window){
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('button');if(!button||button.disabled)return;
  button.classList.add('is-pressed');window.setTimeout(()=>button.classList.remove('is-pressed'),450);
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const rect=button.getBoundingClientRect(),ring=document.createElement('span');
  ring.className='click-feedback';ring.setAttribute('aria-hidden','true');
  ring.style.left=(event.detail?Math.max(rect.left,Math.min(event.clientX,rect.right)):rect.left+rect.width/2)+'px';
  ring.style.top=(event.detail?Math.max(rect.top,Math.min(event.clientY,rect.bottom)):rect.top+rect.height/2)+'px';
  document.body.append(ring);window.setTimeout(()=>ring.remove(),500);
 },true);
}
