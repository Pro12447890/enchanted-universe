/* Ordinary map adapter for saved compact tracks. Schematic units stop here: the
 * physical view consumes EUObjectIndex.attachmentParts, never these markers. */
(function(root){'use strict';
 const C=root.EUCompactPopulation||(typeof require==='function'?require('./compact-population.js'):null);
 const I=root.EUObjectIndex||(typeof require==='function'?require('./object-index.js'):null);
 const H=root.EUHierarchy||(typeof require==='function'?require('./stellar-hierarchy.js'):null);
 const SV=root.EUStellarView||(typeof require==='function'?require('./stellar-view.js'):null);
 const A=root.EUStellarCompactAppearance||(typeof require==='function'?require('./stellar-compact-appearance.js'):null);
 const labels={micro_black_hole:['Микрочёрная дыра','Micro black hole'],white_dwarf:['Белый карлик','White dwarf'],neutron_star:['Нейтронная звезда','Neutron star'],pulsar:['Пульсар','Pulsar'],magnetar:['Магнетар','Magnetar'],star:['Звезда','Star']};
 const typeLabel=(kind,russian=false)=>labels[kind]?.[russian?0:1]||kind;
 function appearance(p){
  const typed=A?.appearance(p.kind);
  if(typed)return {color:typed.tint,pulse:typed.pulsar,dark:false};
  const colors={micro_black_hole:'#04050a'};
  const color=colors[p.kind]||(p.tempK<4000?'#ffbb89':p.tempK<5500?'#ffd5ab':p.tempK<7000?'#fff0ca':p.tempK<10000?'#f1f2ff':'#cadeff');
  return {color,pulse:p.kind==='pulsar',dark:p.kind==='micro_black_hole'};
 }
 function drawBody(ctx,p,x,y,r,rawTicks=A?.animationTicks()??0){
  if(A?.type(p.kind)&&A.draw(ctx,{type:p.kind,x,y,r,rawTicks,phaseKey:p.kind}))return;
  const {color,pulse,dark}=appearance(p);
  ctx.save();ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  if(dark){ctx.strokeStyle='#738198';ctx.lineWidth=1;ctx.stroke();}
  if(pulse){
   const display=root.EUStellarDisplay||(typeof require==='function'?require('./stellar-display.js'):null);
   const wave=display.waveProfile(r,rawTicks);
   const phase=A?.pulsePhase(p.kind,rawTicks,p.kind)??wave.cycle;
   const opacity=wave.alpha*.35*phase*(1-phase)**2;
   if(opacity>0){ctx.globalAlpha*=opacity;ctx.lineWidth=1;ctx.strokeStyle=color;ctx.beginPath();ctx.arc(x,y,r*(2.2+phase*1.8),0,Math.PI*2);ctx.stroke();}
  }
  ctx.restore();
 }
 // Caller supplies the same stellarWorld and screen projection it uses for ordinary stars.
 // BH groups share a single diagram scale (outer apoapsis = 1.98 world units).
 function create(options){
  let source=null,records=null,entries=[],byKey=new Map(),holeScale=new Map();
  function sync(){
   const c=options.catalog(),p=c?.compactPopulation;
   if(c===source&&p===records)return;
   source=c;records=p;entries=c&&p?I.attachmentEntries(c,options.holes()):[];
   byKey=new Map(entries.map(e=>[e.key,e]));holeScale=new Map();
   for(const e of entries)if(e.hostHole){const id=e.hostHole.id;holeScale.set(id,Math.max(holeScale.get(id)||0,C.apocenterAu(e.attachment.orbit)));}
  }
  function scale(e){
   const supplied=options.hostScale?.(e);
   return Number.isFinite(supplied)&&supplied>0?supplied:e.hostHole?1.98/holeScale.get(e.hostHole.id):H.scale(e.system.stellarHierarchy,e.system.planets);
  }
  function place(e,t,realistic){
   const host=options.hostWorld(e),units=scale(e);if(!host||!Number.isFinite(units))return null;
   const q=C.at(e.attachment,t,realistic).relativeAu;
   return {x:host.x+q.x*units,y:host.y+(q.z*.86-q.y*.55)*units};
  }
  function get(e){sync();return e&&byKey.get(e.key);}
  function world(ref){const e=get(ref);return e?place(e,options.ticks(),!!options.realistic?.()):null;}
  function candidates(){
   sync();const out=[],t=options.ticks(),mode=!!options.realistic?.(),zoom=options.zoom();
   for(const e of entries){
    // Don't paint a marker over an unresolved host at galaxy overview zoom.
    const units=scale(e);if(units*zoom*C.apocenterAu(e.attachment.orbit)<3)continue;
    const w=place(e,t,mode);if(!w)continue;
    const x=options.screenX(w.x),y=options.screenY(w.y),r=Math.max(2.5,Math.min(240,e.radiusKm/C.AU_KM*units*zoom));
    if(x < -2*r||y < -2*r||x>options.width()+2*r||y>options.height()+2*r)continue;
    out.push({x,y,r,ref:e});
   }
   return out;
  }
  function draw(ctx){const items=candidates();for(const {ref,x,y,r} of items)drawBody(ctx,ref.profile,x,y,r,options.animationTicks?.()??A?.animationTicks()??0);return items;}
  const pick=(x,y,touch=false)=>SV.pick(candidates(),x,y,touch);
  function focus(ref){
   const e=get(ref);if(!e)return null;const w=world(e);if(!w)return null;
   // Frame the host and orbit together; the marker floor keeps compact radii selectable.
   return {...w,z:Math.max(1,.28*Math.min(options.width(),options.height())/(scale(e)*C.apocenterAu(e.attachment.orbit)))};
  }
  return {world,candidates,pick,draw,focus,entries:()=>{sync();return entries.slice();}};
 }
 function card(container,e,{russian=false,name=v=>v}={}){
  if(!container||!e?.attachment)return false;
  const doc=container.ownerDocument,node=(tag,text)=>{const n=doc.createElement(tag);if(text!=null)n.textContent=text;return n;};
  const l=(ru,en)=>russian?ru:en,a=e.attachment,o=a.orbit,p=e.profile;
  const fmt=v=>Number(v).toLocaleString(russian?'ru-RU':'en-US',{maximumSignificantDigits:6});
  const title=node('h2',name(e.name)),heading=node('div',typeLabel(p.kind,russian));heading.className='sub';
  const table=node('table'),row=(label,value)=>{const tr=node('tr');tr.append(node('td',label),node('td',value));table.append(tr);};
  row(l('Центр орбиты','Orbit host'),e.hostHole?name(e.hostHole.name||e.hostHole.id):name(e.system.name)+' · '+a.hostComponentId);
  row(l('Масса','Mass'),fmt(p.massSolar)+' M☉');
  row(p.kind==='micro_black_hole'?l('Радиус Шварцшильда','Schwarzschild radius'):l('Радиус','Radius'),fmt(p.radiusKm)+l(' км',' km'));
  row(p.kind==='micro_black_hole'?l('Температура Хокинга','Hawking temperature'):l('Температура','Temperature'),fmt(p.tempK)+' K');
  row(l('Магнитное поле','Magnetic field'),fmt(p.magneticGauss)+l(' Гс',' G'));
  row(l('Большая полуось','Semi-major axis'),fmt(o.semiMajorAu)+l(' а.е.',' AU'));row(l('Эксцентриситет','Eccentricity'),fmt(o.eccentricity));
  row(l('Период (физический)','Period (physical)'),fmt(C.periodTicks(a,true)/24000)+l(' сут.',' days'));
  row(l('Период (условная карта)','Period (schematic clock)'),fmt(C.periodTicks(a,false))+l(' тиков',' ticks'));
  const note=node('p',e.hostHole?l('Независимая орбита относительно чёрной дыры.','Independent orbit relative to the black hole.'):l('Положение родительской звезды не изменяется этим объектом.','This object does not displace its host star.'));note.className='sub';
  if(root.EUI18N && ['white_dwarf','neutron_star','pulsar','micro_black_hole'].includes(p.kind))note.textContent+=' '+root.EUI18N.t('object.'+p.kind+'.description');
  container.replaceChildren(title,heading,table,note);container.style.display='flex';container.classList.remove('expanded');return true;
 }
 const api={create,appearance,drawBody,card,typeLabel};root.EUCompactMap=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
