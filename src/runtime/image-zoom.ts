const zoomTargets='.promo-card-zoom img,.product-photo-stage img,.customer-product-card>img,.customer-product-main-photo,.photo-tile>img,.inv-thumb img';

export function initializeImageZoom(signal:AbortSignal){
  const decorated=new WeakSet<Element>();
  const decorate=(node:Node)=>{
    if(!(node instanceof Element))return;
    const images=[...(node.matches(zoomTargets)?[node as HTMLImageElement]:[]),...node.querySelectorAll<HTMLImageElement>(zoomTargets)];
    for(const image of images){
      if(decorated.has(image)||image.closest('button,a'))continue;
      decorated.add(image);image.tabIndex=0;image.setAttribute('role','button');image.setAttribute('aria-label',`Ampliar fotografía${image.alt?' de '+image.alt:''}`);
    }
  };
  const observer=new MutationObserver(records=>{for(const record of records)record.addedNodes.forEach(decorate);});
  observer.observe(document.body,{childList:true,subtree:true});decorate(document.body);
  const show=(image:HTMLImageElement)=>{
    const dialog=document.createElement('dialog');dialog.className='image-zoom-dialog';dialog.setAttribute('aria-label','Fotografía ampliada');
    const close=document.createElement('button');close.type='button';close.className='secondary';close.textContent='Cerrar';
    const hint=document.createElement('p');hint.textContent='Toca o haz clic en la foto para acercar. Desplázate para ver los detalles.';
    const stage=document.createElement('div');stage.className='image-zoom-stage';
    const photo=document.createElement('img');photo.src=image.currentSrc||image.src;photo.alt=image.alt||'Fotografía del equipo';photo.tabIndex=0;photo.setAttribute('role','button');photo.setAttribute('aria-label','Acercar fotografía');photo.setAttribute('aria-pressed','false');
    const toggle=()=>{const active=stage.classList.toggle('is-zoomed');photo.setAttribute('aria-pressed',String(active));photo.setAttribute('aria-label',active?'Alejar fotografía':'Acercar fotografía');stage.scrollLeft=active?(stage.scrollWidth-stage.clientWidth)/2:0;stage.scrollTop=active?(stage.scrollHeight-stage.clientHeight)/2:0;};
    photo.addEventListener('click',toggle);photo.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();toggle();}});
    stage.append(photo);dialog.append(close,hint,stage);document.body.append(dialog);
    const remove=()=>dialog.remove();close.addEventListener('click',()=>dialog.close());dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
    dialog.addEventListener('close',()=>{signal.removeEventListener('abort',remove);dialog.remove();(image.closest<HTMLElement>('button,a')||image).focus({preventScroll:true});},{once:true});signal.addEventListener('abort',remove,{once:true});dialog.showModal();
  };
  document.addEventListener('click',event=>{
    const target=event.target as Element,image=target.closest<HTMLImageElement>(zoomTargets);if(!image||image.closest('.inv-thumb'))return;
    event.preventDefault();event.stopImmediatePropagation();show(image);
  },{capture:true,signal});
  document.addEventListener('keydown',event=>{const image=event.target as HTMLImageElement;if(!image.matches(zoomTargets)||image.closest('button,a')||!['Enter',' '].includes(event.key))return;event.preventDefault();event.stopImmediatePropagation();show(image);},{capture:true,signal});
  signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
}
