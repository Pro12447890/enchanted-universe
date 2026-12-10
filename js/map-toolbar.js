/* Current planet controls use the map's real selection and canonical location path. */
(function(root){'use strict';
  function mount(options){
    const doc=document,flag=doc.getElementById('locationToggle'),share=doc.getElementById('planetShare');
    const name=doc.getElementById('currentPlanetLabel'),preview=doc.getElementById('currentPlanetPreview');
    let previousCatalog=null,previousKey='',previousLang='',current=null;
    const ru=()=>root.EUI18N.current()==='ru';
    const role=entry=>entry&&(entry.role||entry.kind);
    function planet(){const catalog=options.getCatalog(),entry=options.getSelection();
      if(!catalog||!entry||!['planet','compact_planet'].includes(role(entry))||!entry.planet)return null;
      const path=root.EULocationPath.fromEntry(entry,catalog);
      if(!path)return null;
      return{entry,catalog,path,name:options.name(entry.planet?.name||entry.name||entry.planet?.designation||'')};
    }
    function sync(){
      const p=planet(),catalog=options.getCatalog(),lang=root.EUI18N.current(),key=p?.path||'';
      current=p;share.disabled=!p;
      if(p){const ctx=preview.getContext('2d');ctx.clearRect(0,0,preview.width,preview.height);options.drawPreview(ctx,p.entry,preview.width,preview.height);}
      if(previousCatalog===catalog&&previousKey===key&&previousLang===lang)return;
      previousCatalog=catalog;previousKey=key;previousLang=lang;
      const text=p?p.name:(ru()?'Планета не выбрана':'No planet selected');
      name.textContent=text;
      flag.setAttribute('aria-label',(ru()?'Локация: ':'Location: ')+text);flag.title=flag.getAttribute('aria-label');
      share.setAttribute('aria-label',ru()?'Поделиться выбранной планетой':'Share selected planet');
      share.title=p?(ru()?'Ссылка на '+text:'Link to '+text):(ru()?'Сначала выберите планету':'Select a planet first');
      preview.hidden=!p;
      if(!p){const ctx=preview.getContext('2d');ctx.clearRect(0,0,preview.width,preview.height);}
    }
    const fallback=doc.createElement('dialog');fallback.className='planetShareFallback';fallback.setAttribute('aria-labelledby','planetShareTitle');
    const title=doc.createElement('h2');title.id='planetShareTitle';
    const explanation=doc.createElement('p'),input=doc.createElement('input'),close=doc.createElement('button');
    input.type='text';input.readOnly=true;close.type='button';close.textContent='×';
    fallback.append(title,explanation,input,close);doc.body.append(fallback);
    close.onclick=()=>fallback.close();fallback.addEventListener('close',()=>share.focus({preventScroll:true}));
    share.addEventListener('click',async()=>{
      sync();const p=current;if(!p)return;
      const url=options.shareUrl(p.path),label=ru()?'Планета: '+p.name:'Planet: '+p.name;
      const note=options.isImported()?(ru()?'Для открытия импортированного мира потребуется его JSON.':'Opening an imported world requires its catalog JSON.') : '';
      try{
        if(navigator.share){await navigator.share({title:label,text:note,url});return;}
        if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);options.toast(ru()?'Ссылка на планету скопирована':'Planet link copied',false);return;}
        throw new Error('clipboard unavailable');
      }catch(error){
        if(error.name==='AbortError')return;
        title.textContent=label;explanation.textContent=note|| (ru()?'Скопируйте ссылку вручную:':'Copy this link:');
        input.value=url;input.setAttribute('aria-label',ru()?'Ссылка на планету':'Planet link');close.setAttribute('aria-label',ru()?'Закрыть':'Close');
        if(!fallback.open)fallback.showModal();input.focus();input.select();
      }
    });
    const interval=setInterval(()=>{if(!doc.hidden)sync();},250);
    root.addEventListener('eu-lang',sync);sync();
    return{sync,destroy(){clearInterval(interval);fallback.remove();root.removeEventListener('eu-lang',sync);}};
  }
  root.EUMapToolbar={mount};
})(window);
