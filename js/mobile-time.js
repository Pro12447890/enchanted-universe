/* A second view of the live simulation clock; it never owns a separate clock. */
(function(root){'use strict';
  function mount(options){
    const {button}=options, doc=button.ownerDocument;
    const panel=doc.createElement('form');panel.id='mobileTimePopover';panel.className='mobileTimePopover';panel.hidden=true;
    panel.setAttribute('role','group');panel.setAttribute('aria-labelledby','mobileTimeLabel');
    const label=doc.createElement('label');label.id='mobileTimeLabel';label.htmlFor='mobileTimeValue';
    const input=doc.createElement('input');input.id='mobileTimeValue';input.type='text';input.inputMode='decimal';input.autocomplete='off';
    const note=doc.createElement('small');panel.append(label,input,note);doc.body.append(panel);
    button.setAttribute('aria-controls',panel.id);button.setAttribute('aria-expanded','false');
    let visible=false,dim=false,idle=0,closing=0,pointer=false,hover=false,enabled=true;
    const reduced=()=>root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ru=()=>root.EUI18N.current()==='ru';
    function sync(){
      label.textContent=ru()?'Время карты · тики':'Map time · ticks';
      note.textContent=ru()?'20 тиков = 1 секунда при ×1. Часы карты не синхронизированы с игрой.':'20 ticks = 1 second at ×1. Map time is not synchronized with the game.';
      if(doc.activeElement!==input)input.value=String(Math.round(options.getTicks()));
    }
    function interacting(){return pointer||hover||panel.contains(doc.activeElement);}
    function arm(){clearTimeout(idle);idle=0;if(visible&&!interacting())idle=setTimeout(()=>hide(),3000);}
    function hide(immediate=false){
      clearTimeout(idle);clearTimeout(closing);idle=closing=0;visible=false;pointer=hover=false;button.setAttribute('aria-expanded','false');panel.inert=true;
      panel.classList.remove('is-visible');
      const finish=()=>{panel.hidden=true;panel.inert=false;};
      if(immediate||reduced())finish();else closing=setTimeout(finish,180);
    }
    function show(){
      if(!enabled)return;
      clearTimeout(closing);dim=visible?!dim:false;visible=true;panel.hidden=false;panel.inert=false;
      panel.classList.toggle('is-dim',dim);sync();
      button.setAttribute('aria-expanded','true');
      requestAnimationFrame(()=>{if(visible)panel.classList.add('is-visible');});arm();
    }
    function commit(){
      const text=input.value.trim().replace(/\s+/g,'').replace(',','.');
      const value=text===''?NaN:Number(text),valid=Number.isFinite(value)&&value>=0;
      input.setAttribute('aria-invalid',String(!valid));
      if(valid)options.setTicks(value);
      return valid;
    }
    panel.addEventListener('keydown',event=>event.stopPropagation());
    panel.addEventListener('submit',event=>{event.preventDefault();if(commit())button.focus();arm();});
    input.addEventListener('change',commit);
    input.addEventListener('input',()=>{input.removeAttribute('aria-invalid');arm();});
    panel.addEventListener('focusin',()=>{clearTimeout(idle);});
    panel.addEventListener('focusout',()=>queueMicrotask(arm));
    panel.addEventListener('pointerdown',()=>{pointer=true;clearTimeout(idle);});
    doc.addEventListener('pointerup',()=>{if(pointer){pointer=false;arm();}});
    doc.addEventListener('pointercancel',()=>{pointer=false;arm();});
    panel.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse'){hover=true;clearTimeout(idle);}});
    panel.addEventListener('pointerleave',()=>{hover=false;arm();});
    doc.addEventListener('pointerdown',event=>{if(visible&&!panel.contains(event.target)&&!button.contains(event.target))hide();});
    doc.addEventListener('keydown',event=>{if(visible&&event.key==='Escape'&&!doc.querySelector('dialog[open]')){event.preventDefault();event.stopImmediatePropagation();const focused=panel.contains(doc.activeElement);hide();if(focused)button.focus();}},true);
    root.addEventListener('eu-lang',sync);
    return{show,hide,sync,setEnabled(value){enabled=!!value;if(!enabled)hide(true);},state:()=>({visible,dim,idle:!!idle})};
  }
  root.EUTimePopover={mount};
})(window);
