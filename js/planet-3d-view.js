/* Вращаемый глобус: кубическая карта из существующего сферического материала.
 * Декартова выборка сохраняет конечную детализацию на обоих полюсах. */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const normalize = v => { const n = Math.hypot(...v); if (!(n > 0) || !Number.isFinite(n)) throw Error('Invalid direction'); return v.map(x => x / n); };
  const atlases = new WeakMap(), geometry = new Map();
  function faceDirection(face, u, v) {
    return normalize([[1,-v,-u],[-1,-v,u],[u,1,v],[u,-1,-v],[u,-v,1],[-u,-v,-1]][face]);
  }
  function projectDirection(x, y, z) {
    const ax=Math.abs(x), ay=Math.abs(y), az=Math.abs(z);
    if (!(Math.max(ax,ay,az)>0) || ![x,y,z].every(Number.isFinite)) throw Error('Invalid direction');
    if (ax>=ay && ax>=az) return x>=0 ? [0,-z/ax,-y/ax] : [1,z/ax,-y/ax];
    if (ay>=az) return y>=0 ? [2,x/ay,z/ay] : [3,x/ay,-z/ay];
    return z>=0 ? [4,x/az,-y/az] : [5,-x/az,-y/az];
  }
  function sampleAtlas(atlas, x, y, z, out=[0,0,0]) {
    const [face,u,v]=projectDirection(x,y,z), n=atlas.side;
    const fx=clamp((u+1)*.5*(n-1),0,n-1), fy=clamp((v+1)*.5*(n-1),0,n-1);
    const ix=Math.min(n-2,Math.floor(fx)), iy=Math.min(n-2,Math.floor(fy)), tx=fx-ix, ty=fy-iy, data=atlas.faces[face];
    const a=(iy*n+ix)*3,b=a+3,c=a+n*3,d=c+3;
    for(let k=0;k<3;k++)out[k]=(data[a+k]*(1-tx)+data[b+k]*tx)*(1-ty)+(data[c+k]*(1-tx)+data[d+k]*tx)*ty;
    return out;
  }
  function* atlasSteps(sample, prepare, side=64) {
    if(prepare)yield* prepare;
    const atlas={side,faces:Array.from({length:6},()=>new Float32Array(side*side*3))};
    for(let face=0;face<6;face++)for(let y=0;y<side;y++){
      for(let x=0;x<side;x++){
        const dir=faceDirection(face,2*x/(side-1)-1,2*y/(side-1)-1), color=sample(...dir), i=(y*side+x)*3;
        for(let k=0;k<3;k++){if(!Number.isFinite(color[k]))throw Error('Invalid surface color');atlas.faces[face][i+k]=clamp(color[k],0,255);}
      }
      yield (face*side+y+1)/(6*side);
    }
    return atlas;
  }
  function gasSampler(planet, hex) {
    const color=/^#[0-9a-f]{6}$/i.test(hex||'') ? [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)) : [194,170,136];
    let h=2166136261;for(const c of String(planet.seed))h=Math.imul(h^c.charCodeAt(0),16777619);
    const phase=(h>>>0)/4294967296*Math.PI*2, soft=['puffy','super_puff','helium_giant'].includes(planet.archetype);
    return (x,y,z)=>{
      // Полосы газовой атмосферы зависят от направления, без каменных провинций.
      const bands=Math.sin(y*(soft?12:27)+Math.sin(x*7+z*4+phase)*.35);
      const turbulence=Math.sin(x*17+y*13+z*19+phase)*Math.sin(z*23-x*9+phase);
      const gain=1+bands*(soft?.06:.17)+turbulence*.045;
      return color.map(v=>clamp(v*gain,0,255));
    };
  }
  function spherePixels(size) {
    if(geometry.has(size))return geometry.get(size);
    const list=[], radius=size*.44;
    for(let py=0;py<size;py++)for(let px=0;px<size;px++){
      const x=(px+.5-size/2)/radius,y=(size/2-py-.5)/radius,q=x*x+y*y;
      if(q>=1)continue;
      list.push({i:(py*size+px)*4,x,y,z:Math.sqrt(1-q),alpha:clamp((1-Math.sqrt(q))*radius,0,1)*255});
    }
    geometry.set(size,list);return list;
  }
  function renderGlobe(atlas, options={}, target) {
    const size=options.size||256, image=target||new Uint8ClampedArray(size*size*4);
    const yaw=options.yaw||0,pitch=options.pitch||0,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const light=normalize(options.light||[-.55,.35,.8]),color=[0,0,0];
    for(const p of spherePixels(size)){
      const yy=p.y*cp-p.z*sp,zz=p.y*sp+p.z*cp;
      sampleAtlas(atlas,p.x*cy+zz*sy,yy,-p.x*sy+zz*cy,color);
      const diffuse=Math.max(0,p.x*light[0]+p.y*light[1]+p.z*light[2]);
      const gain=options.emissive?.65+.35*diffuse:.08+.92*diffuse;
      image[p.i]=color[0]*gain;image[p.i+1]=color[1]*gain;image[p.i+2]=color[2]*gain;image[p.i+3]=p.alpha;
    }
    return image;
  }
  function drawProjected(ctx, image, size=256) {
    const width=image.naturalWidth||image.width, height=image.naturalHeight||image.height;
    if(!(width>0&&height>0))throw Error('Image is not loaded');
    const fit=size*.88/Math.max(width,height), scale=fit>=1?Math.floor(fit):fit;
    const w=width*scale,h=height*scale,x=(size-w)/2,y=(size-h)/2;
    ctx.clearRect(0,0,size,size);ctx.imageSmoothingEnabled=false;ctx.drawImage(image,x,y,w,h);
    return {x,y,width:w,height:h};
  }
  function mount() {
    const doc=root.document;
    if(!doc)return null;
    const dialog=doc.createElement('dialog');dialog.className='eu-planet3d';
    const top=doc.createElement('div');top.className='eu-planet3d-top';
    const title=doc.createElement('h2'),closeButton=doc.createElement('button');closeButton.type='button';closeButton.textContent='×';
    top.append(title,closeButton);
    const canvas=doc.createElement('canvas');canvas.width=canvas.height=256;canvas.tabIndex=0;canvas.className='eu-planet3d-canvas';
    const status=doc.createElement('p');status.className='eu-planet3d-status';status.setAttribute('role','status');
    const controls=doc.createElement('div');controls.className='eu-planet3d-controls';
    const pause=doc.createElement('button'),reset=doc.createElement('button');pause.type=reset.type='button';controls.append(pause,reset);
    const note=doc.createElement('p');note.className='eu-planet3d-note';
    dialog.append(top,canvas,status,controls,note);doc.body.append(dialog);
    const ctx=canvas.getContext('2d'), pixels=ctx.createImageData(256,256);
    let atlas=null, pending=null, planet=null, yaw=0,pitch=0,auto=false,dirty=true,raf=0,last=0,drawn=0,drag=null,failed=false;
    let projected=false,sprite=null,spriteReady=false,removeImageListeners=null,titleBase='';
    const ru=()=>root.EUI18N?.current()==='ru';
    function labels(){
      title.textContent=titleBase+(projected?(ru()?' · исходный вид':' · original view'):' · 3D');
      closeButton.setAttribute('aria-label',ru()?'Закрыть предпросмотр':'Close preview');
      canvas.setAttribute('aria-label',projected
        ?(ru()?'Исходное изображение планеты с карты.':'Original planet image from the map.')
        :(ru()?'3D-глобус. Перетаскивание или стрелки — вращение, пробел — пауза.':'3D globe. Drag or arrow keys to rotate; space pauses rotation.'));
      controls.hidden=projected;dialog.classList.toggle('is-projected',projected);
      pause.textContent=auto?(ru()?'Пауза':'Pause'):(ru()?'Вращать':'Rotate');pause.setAttribute('aria-pressed',String(auto));
      reset.textContent=ru()?'Сбросить поворот':'Reset rotation';
      note.textContent=projected
        ?(ru()?'Исходный вид планеты с карты. Изображение содержит одну проекцию; данные для вращения отсутствуют.':'Original planet view from the map. The image contains one projection; rotation data is unavailable.')
        :(ru()?'Перетаскивайте глобус или используйте стрелки. Материалы как на карте; освещение схематическое.':'Drag the globe or use arrow keys. Materials match the map; lighting is schematic.');
    }
    function request(){if(!raf&&dialog.open&&!doc.hidden&&(pending||dirty||auto&&atlas))raf=root.requestAnimationFrame(tick);}
    function tick(now){
      raf=0;if(!dialog.open||doc.hidden)return;
      if(projected){
        if(spriteReady&&dirty){drawProjected(ctx,sprite);drawn++;dirty=false;}
        return;
      }
      if(pending){
        const deadline=root.performance.now()+8;
        try{
          do{const step=pending.next();if(step.done){atlas=step.value;atlases.set(planet,atlas);pending=null;dirty=true;status.textContent='';break;}}while(root.performance.now()<deadline);
        }catch(error){pending=null;failed=true;status.textContent=ru()?'Не удалось подготовить материал':'Could not prepare the material';}
      }
      if(atlas){
        if(auto&&!drag){yaw+=Math.min(.05,(now-(last||now))/1000)*.2;dirty=true;}
        if(dirty){renderGlobe(atlas,{yaw,pitch,light:currentLight,emissive:planet.archetype==='brown_dwarf'},pixels.data);ctx.putImageData(pixels,0,0);drawn++;dirty=false;}
      }
      last=now;if(pending||(auto&&atlas))request();
    }
    let currentLight=[-.55,.35,.8];
    function close(){dialog.close();stop();}
    function stop(){if(raf)root.cancelAnimationFrame(raf);raf=0;pending=null;drag=null;last=0;if(removeImageListeners)removeImageListeners();removeImageListeners=null;}
    closeButton.onclick=close;dialog.addEventListener('close',stop);
    dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}});
    pause.onclick=()=>{if(projected)return;auto=!auto;labels();request();};
    reset.onclick=()=>{if(projected)return;yaw=pitch=0;dirty=true;request();};
    canvas.addEventListener('pointerdown',e=>{if(projected)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);canvas.focus();e.preventDefault();e.stopPropagation();});
    canvas.addEventListener('pointermove',e=>{if(projected||!drag||drag.id!==e.pointerId)return;yaw+=(e.clientX-drag.x)*.012;pitch+=(e.clientY-drag.y)*.012;drag.x=e.clientX;drag.y=e.clientY;dirty=true;request();});
    const release=e=>{if(drag?.id===e.pointerId){drag=null;request();}};
    canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',release);
    canvas.addEventListener('keydown',e=>{
      if(projected)return;
      if(e.key===' '){pause.click();}else if(e.key==='Home'){reset.click();}else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
        yaw+=(e.key==='ArrowRight'?.15:e.key==='ArrowLeft'?-.15:0);pitch+=(e.key==='ArrowDown'?.15:e.key==='ArrowUp'?-.15:0);dirty=true;request();
      }else return;e.preventDefault();e.stopPropagation();
    });
    const visibility=()=>{last=0;if(doc.hidden){if(raf)root.cancelAnimationFrame(raf);raf=0;}else request();};
    doc.addEventListener('visibilitychange',visibility);
    const language=()=>{labels();};root.addEventListener('eu-lang',language);
    function show(options){
      if(!options?.planet)throw Error('Planet required');
      stop();planet=options.planet;currentLight=normalize(options.light||[-.55,.35,.8]);
      titleBase=options.title||planet.designation||planet.name||'';
      projected=!!options.projectedSprite;sprite=options.projectedSprite||null;spriteReady=false;
      yaw=pitch=0;failed=false;dirty=true;auto=!projected&&!root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      ctx.clearRect(0,0,256,256);atlas=projected?null:atlases.get(planet)||null;
      if(projected){
        const loaded=()=>{spriteReady=true;status.textContent='';dirty=true;request();};
        const error=()=>{failed=true;status.textContent=ru()?'Не удалось загрузить исходное изображение':'Could not load the original image';};
        if(sprite.complete){if(sprite.naturalWidth>0)loaded();else error();}
        else{sprite.addEventListener('load',loaded,{once:true});sprite.addEventListener('error',error,{once:true});removeImageListeners=()=>{sprite.removeEventListener('load',loaded);sprite.removeEventListener('error',error);};}
      }else if(!atlas){
        if(planet.category==='gas_giant')pending=atlasSteps(gasSampler(planet,options.gasColor),null);
        else{const sampler=root.EUPlanetMaterials.directionSampler(planet);pending=atlasSteps(sampler.sample,sampler.prepare());}
      }
      if(!failed)status.textContent=(pending||projected&&!spriteReady)?(ru()?'Подготовка материала…':'Preparing material…'):'';labels();
      if(!dialog.open)dialog.showModal();canvas.focus();request();return true;
    }
    return {show,close,snapshot:()=>({open:dialog.open,mode:projected?'projected':'globe',spriteSource:projected?sprite?.currentSrc||sprite?.src||'':null,ready:projected?spriteReady:!!atlas,pending:projected?dialog.open&&!spriteReady&&!failed:!!pending,failed,auto,yaw,pitch,frames:drawn,scheduled:!!raf}),destroy(){close();doc.removeEventListener('visibilitychange',visibility);root.removeEventListener('eu-lang',language);dialog.remove();}};
  }
  const api={mount,faceDirection,projectDirection,sampleAtlas,atlasSteps,renderGlobe,gasSampler,drawProjected};
  root.EUPlanet3D=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
