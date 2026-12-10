/* Dedicated tool destinations; existing links carry the current catalog/query. */
(function(){'use strict';
 const svg='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.7"/><rect x="14" y="3" width="7" height="7" rx="1.7"/><rect x="3" y="14" width="7" height="7" rx="1.7"/><path d="M17.5 14v7M14 17.5h7" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
 function mount(){
  const dialog=document.createElement('dialog');dialog.id='toolsDialog';dialog.className='tools-dialog';document.body.append(dialog);
  const ru=()=>EUI18N.current()==='ru',reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timer=0,opener=null,afterClose=null;
  function close(after){
   if(!dialog.open){if(typeof after==='function')after();return;}
   if(dialog.classList.contains('tools-closing'))return;
   afterClose=typeof after==='function'?after:null;
   clearTimeout(timer);dialog.classList.add('tools-closing');dialog.inert=true;
   const finish=()=>{timer=0;dialog.close();};
   if(reduced())finish();else timer=setTimeout(finish,180);
  }
  function build(){
   dialog.replaceChildren();const header=document.createElement('header'),title=document.createElement('h2'),x=document.createElement('button');
   title.id='toolsTitle';title.textContent=ru()?'Инструменты Вселенной':'Universe tools';dialog.setAttribute('aria-labelledby',title.id);
   x.type='button';x.dataset.close='';x.textContent='×';x.setAttribute('aria-label',ru()?'Закрыть':'Close');x.onclick=close;header.append(title,x);
   const note=document.createElement('p');note.textContent=ru()?'Генераторы, справочники и статистика':'Generators, references and statistics';
   const grid=document.createElement('div');grid.className='tool-grid';dialog.append(header,note,grid);
   for(const[id,icon,r,e]of [['planets','◉','Генератор планет','Planet generator'],['charts','▥','Статистика','Statistics'],['crafts','◇','Крафты','Crafts'],['achievements','✧','Достижения','Advancements'],['starBrowserOpen','✦','Браузер звёзд','Star browser']]){
    const source=document.getElementById(id),a=document.createElement(source?.tagName==='A'?'a':'button');a.className='tool-tile';
    const symbol=document.createElement('span'),text=document.createElement('strong');symbol.className='tool-symbol';symbol.textContent=icon;symbol.setAttribute('aria-hidden','true');text.textContent=ru()?r:e;a.append(symbol,text);
    if(a.tagName==='A'){a.href=source.getAttribute('href');if(source.target)a.target=source.target;a.rel='noopener noreferrer';}
    else{a.type='button';a.onclick=()=>close(()=>source?.click());}grid.append(a);
   }
  }
  function open(){clearTimeout(timer);opener=document.activeElement;dialog.inert=false;dialog.classList.remove('tools-closing');build();dialog.classList.add('tools-entering');if(!dialog.open)dialog.showModal();requestAnimationFrame(()=>dialog.classList.remove('tools-entering'));}
  const button=document.createElement('button');button.type='button';button.id='desktopTools';button.className='tgk tools-button';button.innerHTML=svg;button.onclick=open;document.querySelector('.dockrow').prepend(button);
  function label(){button.title=ru()?'Инструменты':'Tools';button.setAttribute('aria-label',button.title);}label();window.addEventListener('eu-lang',label);
  dialog.addEventListener('close',()=>{clearTimeout(timer);dialog.inert=false;dialog.classList.remove('tools-closing','tools-entering');const next=afterClose;afterClose=null;if(next)next();else if(opener?.isConnected)opener.focus({preventScroll:true});});
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  let outside=false;const isOutside=e=>{const r=dialog.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;};
  dialog.addEventListener('pointerdown',event=>outside=event.target===dialog&&isOutside(event));
  dialog.addEventListener('click',event=>{if(outside&&event.target===dialog&&isOutside(event))close();outside=false;});dialog.addEventListener('pointercancel',()=>outside=false);
  return{open,svg};
 }
 window.EUTools={mount,icon:svg};
})();
