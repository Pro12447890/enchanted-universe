/* One catalog index, no textures or second generator. Positions are uncompressed ly. */
(function(){'use strict';
 const SV=globalThis.EUStellarView||(typeof module!=='undefined'?require('./stellar-view.js'):null);
 const H=globalThis.EUHierarchy||(typeof module!=='undefined'?require('./stellar-hierarchy.js'):null),O=globalThis.EUOrbits||(typeof module!=='undefined'?require('./orbits.js'):null);
 const Facts=globalThis.EUSurfaceFacts||(typeof module!=='undefined'?require('./surface-facts.js'):null);
 const C=globalThis.EUCompactPopulation||(typeof module!=='undefined'?require('./compact-population.js'):null);
 const AU_LY=1/63241.07708427,KM_LY=1/9460730472580.8;
 const text=v=>String(v??'').toLocaleLowerCase().replace(/ё/g,'е');
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
 function esi(p){
  if(!finite(p.temperatureC)||!finite(p.gravity)||!finite(p.diameterEarth)||p.category==='gas_giant')return null;
  const R=Math.max(.05,p.diameterEarth),g=Math.max(.05,p.gravity),values=[R,g/R,Math.sqrt(g*R),Math.max(1,p.temperatureC+273.15)],targets=[1,1,1,288.15],weights=[.57,1.07,.70,5.58];
  let n=1;values.forEach((x,i)=>n*=Math.max(1e-6,1-Math.abs((x-targets[i])/(x+targets[i])))**(weights[i]/4));
  return Math.max(0,Math.min(1,n*({none:.55,minimal:.72,thin:.86,moderate:1,medium:1,thick:.93}[p.atmosphere]??.86)*Math.max(.6,Math.min(1,1-(p.radiation||0)/400))));
 }
 function habitable(p){
  if(p.mystery||!['moderate','medium'].includes(p.atmosphere))return false;
  const parts=(p.composition||[]).filter(Boolean),explicit=parts.some(v=>v.includes(':'));let total=0,oxygen=0;
  for(const raw of parts){const [gas,value]=raw.split(':'),amount=explicit&&value!==undefined?Math.max(0,Number(value)||0):1/parts.length;total+=amount;if(gas.trim().toUpperCase()==='O2')oxygen+=amount;}
  return total>0&&oxygen/total>=.10;
 }
 const JOVIAN_PER_SUN=1047.566;
 // Вид тела для каталога считает физика (EUBodyClass), а размещение в системе — `role`.
 // Ключи, порядок обхода и поля записей не меняются: коричневый карлик проходит
 // тот же обход, что раньше, и position() ведёт его по ветке звезды или планеты.
 function kindOf(role,spec){
  if(role!=='star'&&role!=='companion'&&role!=='planet')return role;
  const starClass=String(spec.starClass||''),archetype=String(spec.archetype||''),solar=Number(spec.massSolar),C=typeof window!=='undefined'?window.EUBodyClass:null;
  const massMj=Number.isFinite(solar)&&solar>0?solar*(C&&C.JUPITER_PER_SUN||JOVIAN_PER_SUN):null;
  const byMass=C&&massMj!=null?C.classify(massMj).kind:null;
  return starClass==='brown_dwarf'||archetype==='brown_dwarf'||byMass==='substellar'?'substellar':role;
 }
 // Decode only the catalog's explicit population. In particular, never generate missing records.
 function attachmentEntries(catalog,holes){
  const pop=catalog?.compactPopulation;
  if(!C||catalog?.generationModel!=='ClassicClimateV4'||pop?.version!==C.VERSION||!Array.isArray(pop.attachments)||!pop.attachments.length)return [];
  const systems=new Map(catalog.systems.map((system,si)=>[system.id,{system,si}]));
  const holeMap=new Map(holes.map((hostHole,hi)=>[hostHole.id,{hostHole,hi}]));
  const out=[],seen=new Set();
  for(const record of pop.attachments){
   const a=typeof record==='string'?C.decode(record):C.fromJson(record),p=a.profile;
   if(a.worldSeed!==String(catalog.worldSeed)||seen.has(a.id))continue;
   const bh=a.role===C.BH_HOST_STAR,host=(bh?holeMap:systems).get(a.hostSystemId);
   if(!host)continue;
   const leaf=host.system?.stellarHierarchy?.components.find(c=>c.id===a.hostComponentId);
   if(bh?a.hostComponentId!=='BH':!leaf)continue;
   seen.add(a.id);
   const stem=leaf?.name||host.hostHole?.name||'BH-'+(host.hi+1);
   const code={neutron_star:'NS',pulsar:'PSR',white_dwarf:'WD',micro_black_hole:'µBH',star:'★'}[p.kind];
   out.push({...host,key:'attachment:'+a.id,id:a.id,role:'attachment',kind:'attachment',attachment:a,profile:p,star:p.kind,
    name:stem+' · '+code+(bh?' '+(a.ordinal+1):''),sm:!!host.system?.smesharia,orbitAu:a.orbit.semiMajorAu,
    radiusKm:p.radiusKm,diameter:p.radiusKm/6371,mass:p.massSolar,temperatureK:p.tempK,field:p.magneticGauss,
    ...(p.kind===C.Kind.MICRO_BLACK_HOLE?{rs:p.radiusKm}:{})});
  }
  return out;
 }
 // Keep small AU offsets separate from potentially enormous LY coordinates for the physical view.
 // Each BH track is relative to the fixed catalog hole, not an aggregate of pair barycentres.
 function attachmentParts(e,catalog,adapter,ticks,realistic=O.isRealistic()){
  if(!e?.attachment||!Number.isFinite(ticks))return null;
  const s=e.system,h=e.hostHole,a=e.attachment;
  const center=h?[h.xLy,h.yLy,h.zLy]:s?.positionLy?[Number(s.positionLy.x),Number(s.positionLy.y??0),Number(s.positionLy.z)]:s&&adapter.systemLy(catalog.worldSeed,e.si,s.distanceLy,s);
  if(!center||!center.every(Number.isFinite))return null;
  const leaf=h?{x:0,y:0,z:0}:H.positions(s.stellarHierarchy,ticks,realistic).get(a.hostComponentId);
  if(!leaf)return null;
  const q=C.at(a,ticks,realistic).relativeAu;
  return {center,local:[(leaf.x+q.x)*AU_LY,(leaf.y+q.y)*AU_LY,(leaf.z+q.z)*AU_LY]};
 }
 function compactViewAPI(){return globalThis.EUCompactHostView||(typeof module!=='undefined'?require('./compact-host-view.js'):null);}
 function compactParts(e,catalog,adapter,ticks,realistic=O.isRealistic()){
  if(!['compact_host','compact_planet','compact_moon'].includes(e?.role))return null;
  return compactViewAPI()?.parts(e,catalog,adapter,ticks,realistic,attachmentEntries(catalog,adapter.holes()),attachmentParts)||null;
 }
 function index(catalog,adapter){
  const entries=[],byKey=new Map();
  const put=e=>{e.role=e.role||e.kind;e.name=String(e.name||e.key);e.biomes=e.biomes||[];e.gases=e.gases||[];e.search=text([e.name,e.id,e.designation,e.system?.name,e.star,e.category,e.archetype,...e.biomes,...e.gases,...(e.aliases||[]),adapter.name?.(e.name)].join(' '));entries.push(e);byKey.set(e.key,e);return e};
  for(const [si,s] of catalog.systems.entries()){
   const common={system:s,si,sm:!!s.smesharia,id:s.id};
   put({...common,key:'system:'+si,kind:'system',name:s.name,star:s.star,moons:s.planets.reduce((n,p)=>n+(p.moons||0),0),planets:s.planets.length});
   if(['ClassicClimateV3','ClassicClimateV4'].includes(s.generationModel)&&s.stellarHierarchy){for(const c of s.stellarHierarchy.components){const role=c.id==='A'?'star':'companion',key=c.id==='A'?'star:'+si:c.id==='B'?'companion:'+si:'companion:'+si+':'+c.id;put({...common,key,kind:kindOf(role,{starClass:c.star,massSolar:c.mass}),role,componentId:c.id,name:c.name,star:c.star,temperatureK:c.temperatureK,luminosity:c.luminosity,mass:c.mass,radiusKm:c.radiusAu*149597870.7,diameter:c.radiusAu*2*149597870.7/12742});}}else for(const role of ['star','companion']){
    if(role==='companion'&&!s.companion)continue;const key=role==='star'?s.star:s.companion.star,d=adapter.star(key),massSolar=role==='star'?(s.massSolar||adapter.mass(key)):(s.companion.massSolar||adapter.mass(key));
    const starName=role==='star'?s.name:s.companion.name;
     const radiusKm=H.legacyComponent(role==='star'?'A':'B',starName,key).radiusAu*149597870.7;
     put({...common,key:role+':'+si,kind:kindOf(role,{starClass:key,massSolar}),role,name:starName,star:key,temperatureK:d.t,luminosity:d.lum,mass:massSolar,radiusKm,diameter:radiusKm/6371});
   }
   for(const [pi,p] of s.planets.entries()){
    const hosts=SV?SV.hostComponents(s,p):[{star:s.star}],hostStars=[...new Set(hosts.map(c=>c.star))];
     const cities=globalThis.EUCities||(typeof module!=='undefined'?require('./city-lights.js'):null),cityLevel=cities?cities.level(p):0,cityOrbital=cities?cities.orbital(p):0;
     const groundLight=cities?cities.groundColor(p):'none',ringLight=cities?cities.ringColor(p):'none';
     const body={...common,pi,planet:p,category:p.category,archetype:p.archetype,atmosphere:p.atmosphere,temperatureC:p.mystery?null:p.temperatureC,gravity:p.mystery?null:p.gravity,radiation:p.mystery?null:p.radiation,field:p.mystery?null:(p.gauss??p.magneticGauss),diameter:p.diameterEarth,radiusKm:p.diameterEarth*6371,orbitAu:p.orbitAu,moons:p.moons,rings:!!p.rings,cityLevel,cityOrbital,groundLight,ringLight,land:p.category!=='gas_giant'&&!p.mystery&&!['forbidden','brown_dwarf'].includes(p.archetype),biomes:p.biomes,gases:(p.composition||[]).map(x=>x.split(':')[0].trim().toUpperCase()),esi:p.mystery?null:esi(p),habitable:habitable(p),life:Facts.life(p)};
    put({...body,key:`planet:${si}:${pi}`,kind:kindOf('planet',{archetype:p.archetype}),role:'planet',name:p.name,designation:p.designation,id:p.id,aliases:p.aliases,star:hostStars[0]||s.star,hostStars});
    for(const m of adapter.moons(p)){
     const cat=m.category||m.type,diameter=2*m.radiusKm/12742,mp={...m,category:cat,diameterEarth:diameter};
     put({...common,pi,planet:p,moon:m,key:`moon:${si}:${pi}:${m.index}`,kind:'moon',name:m.name,star:hostStars[0]||s.star,hostStars,category:cat,archetype:m.archetype,temperatureC:m.temperatureC,gravity:m.gravity,radiation:m.radiation,diameter,radiusKm:m.radiusKm,atmosphere:m.atmosphere,biomes:m.biomes,gases:(m.composition||[]).map(x=>x.split(':')[0].trim().toUpperCase()),rings:false,land:cat!=='gas_giant'&&m.archetype!=='forbidden',habitable:habitable(m),life:Facts.life(m),esi:esi(mp)});
    }
   }
  }
  const holes=adapter.holes();
   for(const [hi,h] of holes.entries()){
   const d=adapter.holeProfile(h,catalog.worldSeed);put({key:'hole:'+h.id,id:h.id,name:h.name||`BH-${hi+1}`,kind:'hole',hole:h,hi,mass:d.massSolar,rs:d.schwarzschildKm,radiusKm:d.schwarzschildKm,spin:d.spin,accretion:d.accretion,diskTemperature:d.diskTemperatureK,physicsProvenance:d.provenance,gasSupplyStatus:d.gasSupplyStatus,sm:false});
  }
  for(const e of attachmentEntries(catalog,holes))put(e);
   if(Object.hasOwn(catalog,'compactHostPlanets')){
    const view=compactViewAPI();if(!view)throw new TypeError('Compact-host view module unavailable');
    for(const entry of view.entries(catalog)){
     const e={...entry};
     if(e.role!=='compact_host'){
      const p=e.role==='compact_moon'?e.materialBody:e.planet,cities=globalThis.EUCities||(typeof module!=='undefined'?require('./city-lights.js'):null);
      e.esi=esi(p);e.habitable=habitable(p);e.life=Facts.life(p);
      if(e.role==='compact_planet'&&cities){e.cityLevel=cities.level(p);e.cityOrbital=cities.orbital(p);e.groundLight=cities.groundColor(p);e.ringLight=cities.ringColor(p);}
     }
     if(byKey.has(e.key))throw new TypeError('Duplicate compact-host typed key');put(e);
    }
   }
   return{entries,byKey};
 }
 function position(e,catalog,adapter,ticks){
  // Ветку движения выбирает `role` (размещение), а не `kind` (вид): коричневый
  // карлик с видом substellar остаётся звездой/планетой для орбитальной физики.
  const role=e.role||e.kind;
  if(['compact_host','compact_planet','compact_moon'].includes(role)){const p=compactParts(e,catalog,adapter,ticks);return p?add(p.center,p.local):null;}
   if(role==='attachment'){const p=attachmentParts(e,catalog,adapter,ticks);return p?add(p.center,p.local):null;}
   if(role==='hole')return[e.hole.xLy,e.hole.yLy,e.hole.zLy];
  const s=e.system,pos=s.positionLy;let origin=pos?[Number(pos.x),Number(pos.y||0),Number(pos.z)]:adapter.systemLy(catalog.worldSeed,e.si,s.distanceLy,s);
  if(!origin.every(Number.isFinite))return null;
  const binary=adapter.binary(s,ticks),offset=(part)=>{
   if(!binary)return[0,0,0];const point=part==='primary'?binary.primary:binary.secondary;
   return[point.x*AU_LY,(point.z||0)*AU_LY,(point.y||0)*AU_LY];
  };
  if(role==='system')return origin;
   if(['ClassicClimateV3','ClassicClimateV4'].includes(s.generationModel)&&s.stellarHierarchy){const h=s.stellarHierarchy,points=H.positions(h,ticks,O.isRealistic());if(role==='star'||role==='companion'){const v=points.get(e.componentId||(role==='star'?'A':'B'));return add(origin,[v.x*AU_LY,v.y*AU_LY,v.z*AU_LY]);}if(O.hierarchyOrbit(s,e.planet)){const v=points.get(e.planet.orbitHost);origin=add(origin,[v.x*AU_LY,v.y*AU_LY,v.z*AU_LY]);}}
  if(role==='star')return add(origin,offset('primary'));
  if(role==='companion')return add(origin,offset('secondary'));
  const host=e.planet.orbitHost||((String(e.planet.archetype||'').includes('circumbinary'))?'barycenter':'primary');if(host!=='barycenter'&&!O.hierarchyOrbit(s,e.planet))origin=add(origin,offset(host));
  const p=adapter.planetAu(s,e.planet,ticks);if(!p)return null;
  origin=add(origin,[p.x*AU_LY,p.z*AU_LY,p.y*AU_LY]);
  if(role==='moon'){
   const m=e.moon,parent=e.planet,tilt=(m.tiltDeg||0)*Math.PI/180,yaw=(m.yawDeg||0)*Math.PI/180,r=m.distanceKm*KM_LY;
   let period=Math.max(1,Number(m.periodTicks)||1);
   // Только скрытая 3D: точный период OrbitMode.moonPeriod, без округления экранных орбит.
   if(O.isRealistic()){
    const parentRadius=parent.diameterEarth>0?6371*parent.diameterEarth:parent.category==='gas_giant'?71492:6371;
    const G=6.674e-11,g=Math.max(.05,parent.gravity??1)*9.80665,radius=Math.max(2e5,Math.max(1,parentRadius)*1000);
    const mass=Math.max(1e21,g*radius*radius/G),distance=Math.max(1e6,m.distanceKm*1000);
    const seconds=2*Math.PI*Math.sqrt(Math.pow(distance,3)/(G*mass));
    period=Math.max(60,seconds/86400*24000);
   }
   // Общий Y-up кадр каталога: SiblingSkyMath.orbitPos уже не требует перестановки осей.
   const a=2*Math.PI*(ticks/period+(Number(m.phaseOffset??m.phase)||0));
   const x=Math.cos(a)*r,y=Math.sin(a)*Math.cos(tilt)*r,z=Math.sin(a)*Math.sin(tilt)*r;
   origin=add(origin,[x*Math.cos(yaw)-z*Math.sin(yaw),y,x*Math.sin(yaw)+z*Math.cos(yaw)]);
  }
  return origin;
 }
 function query(entries,filters,ref,catalog,adapter,ticks){
  const ranges=filters.ranges||{},wanted=filters.biomes||[],gases=(filters.gases||'').split(/[ ,;]+/).map(x=>x.trim().toUpperCase()).filter(Boolean),q=text(filters.text).trim();
  const out=[];for(const e of entries){
   if(q&&!e.search.includes(q)&&!text(adapter.name?.(e.name)).includes(q)&&!e.biomes.some(b=>text(adapter.biome?.(b)).includes(q)))continue;
   if(filters.kind&&(Array.isArray(filters.kind)?!filters.kind.includes(e.kind):e.kind!==filters.kind))continue;
   if(filters.star){const wanted=Array.isArray(filters.star)?filters.star:[filters.star];if(!(e.hostStars||[e.star]).some(star=>wanted.includes(star)))continue;}
   if(filters.category&&(Array.isArray(filters.category)?!filters.category.includes(e.category):e.category!==filters.category))continue;
   if(filters.atmosphere&&(Array.isArray(filters.atmosphere)?!filters.atmosphere.includes(e.atmosphere):e.atmosphere!==filters.atmosphere))continue;
   if(filters.archetype&&(Array.isArray(filters.archetype)?!filters.archetype.includes(e.archetype):e.archetype!==filters.archetype))continue;
   let ok=true;for(const k of ['rings','land','habitable','life','sm'])if(filters[k]!==undefined&&filters[k]!==''&&e[k]!==filters[k])ok=false;if(!ok)continue;
   for(const key of ['groundLight','ringLight'])if(filters[key]&&e[key]!==filters[key])ok=false;if(!ok)continue;
    if(filters.technogenicity&&filters.technogenicity!=='any'){const type=filters.technogenicity;if(!['planet','compact_planet'].includes(e.role||e.kind)||!e.planet)continue;const ground=!!e.groundLight&&e.groundLight!=='none',orbital=!!e.ringLight&&e.ringLight!=='none';if(type==='none'&&(ground||orbital))continue;if(type==='cities'&&!ground)continue;if(type==='artificial-rings'&&!orbital)continue;if(type==='both'&&!(ground&&orbital))continue;if(type==='warm-ground'&&e.groundLight!=='warm')continue;if(type==='cool-ground'&&e.groundLight!=='cool')continue;if(type==='warm-orbital'&&e.ringLight!=='warm')continue;if(type==='cool-orbital'&&e.ringLight!=='cool')continue;if(!['none','cities','artificial-rings','both','warm-ground','cool-ground','warm-orbital','cool-orbital'].includes(type))continue;}
    if(wanted.length&&!(filters.biomeMode==='all'?wanted.every(b=>e.biomes.includes(b)):wanted.some(b=>e.biomes.includes(b))))continue;
   if(gases.length&&!gases.every(g=>e.gases.includes(g)))continue;
   for(const [k,r] of Object.entries(ranges)){
    if(r.min==null&&r.max==null)continue;
    if(!finite(e[k])||(r.min!=null&&e[k]<r.min)||(r.max!=null&&e[k]>r.max)){ok=false;break;}
   }if(!ok)continue;
   const p=position(e,catalog,adapter,ticks),raw=p&&ref?distance(p,ref):null,d=finite(raw)?raw:null;
   if((filters.distanceMin!=null||filters.distanceMax!=null)&&(!finite(d)||(filters.distanceMin!=null&&d<filters.distanceMin)||(filters.distanceMax!=null&&d>filters.distanceMax)))continue;
   out.push({entry:e,distance:d});
  }
  const sort=filters.sort||'distance';out.sort((a,b)=>sort==='name'?a.entry.name.localeCompare(b.entry.name):sort==='esi'?(b.entry.esi??-1)-(a.entry.esi??-1):(a.distance??Infinity)-(b.distance??Infinity)||a.entry.name.localeCompare(b.entry.name));return out;
 }
 const api={index,position,attachmentEntries,attachmentParts,compactParts,query,esi,habitable,distance,AU_LY,KM_LY};if(typeof window!=='undefined')window.EUObjectIndex=api;if(typeof module!=='undefined')module.exports=api;
})();
