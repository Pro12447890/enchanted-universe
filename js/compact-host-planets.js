/* Compact-host schema adapter. Explicit inputs only; no generation, lookup, I/O, or RNG. */
(function (root, factory) {
  const api = factory();
  if (root) root.EUCompactHostPlanets = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SCHEMA='eu.compact-host-planets.v1', FIELD='compactHostPlanets';
  const FRAME='relative-kepler-y-up', REAL_YEAR_TICKS=8766000;
  const KM_PER_AU=149597870.7, EARTHS_PER_SUN=332946.0487, EARTH_RADIUS_KM=6371;
  const MAX_HOSTS=256, MAX_PLANETS=2048, MAX_MOONS=32, MAX_DEPTH=32;
  const MAX_CHARS=8*1024*1024, MAX_VALUES=300000;
  const KINDS=new Set(['star','white_dwarf','neutron_star','pulsar']);
  const BASES=new Set(['measured','inferred','assumed','synthetic']);
  const CATEGORIES=new Set(['very_hot','hot','temperate','habitable','cold_habitable','distant','gas_giant']);
  const ATMOSPHERES=new Set(['none','minimal','thin','moderate','medium','thick']);
  const ARCHETYPES=new Set(('airless rocky_thin desert mars_like tundra ice snowball ocean hycean lava iron carbon sulfur radioactive gas_giant ice_giant hot_jupiter ultrahot puffy super_puff brown_dwarf helium_giant evaporating chthonian rogue tidal_eyeball circumbinary moon_rocky moon_icy moon_titan moon_volcanic dwarf_planet asteroid comet magnetar_sky black_hole_sky super_earth mini_neptune magnetic ammonia panthalassic gas_dwarf cryovolcanic pulsar toroidal withered forbidden mystery').split(' '));
  const fail=why=>{throw new TypeError(why);}, requireValue=(ok,why)=>{if(!ok)fail(why);};
  function finite(...values){requireValue(values.every(v=>typeof v==='number'&&Number.isFinite(v)),'Nonfinite or non-number');}
  function positive(v){finite(v);requireValue(v>0,'Expected positive');}
  function nonnegative(...v){finite(...v);requireValue(v.every(x=>x>=0),'Expected nonnegative');}
  function interval(v,lo,hi,inclusive=true){finite(v);requireValue(v>=lo&&(inclusive?v<=hi:v<hi),'Out of range');}
  function close(a,b,why){finite(a,b);requireValue(Math.abs(a-b)<=1e-10*Math.max(Math.abs(a),Math.abs(b)),why);}
  function unicode(s,max=8192){
    requireValue(typeof s==='string'&&s.length<=max,'Invalid string length/type');
    for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c>=0xd800&&c<=0xdbff){const d=s.charCodeAt(++i);requireValue(d>=0xdc00&&d<=0xdfff,'Unpaired surrogate');}else requireValue(c<0xdc00||c>0xdfff,'Unpaired surrogate');}
  }
  function text(s,max=8192){unicode(s,max);requireValue(s.trim().length>0&&!/[\u0000-\u001f\u007f]/.test(s),'Invalid text');}
  function resource(s){text(s,256);requireValue(/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(s)&&!s.includes('..')&&!s.includes('//'),'Invalid resource identity');}
  function seed(s){text(s,20);requireValue(/^-?(0|[1-9][0-9]*)$/.test(s),'Seed must be a canonical signed64 string');const n=BigInt(s);requireValue(n>=-(1n<<63n)&&n<=(1n<<63n)-1n&&String(n)===s,'Seed outside signed64 or noncanonical');return s;}
  function object(o){requireValue(o!==null&&typeof o==='object'&&!Array.isArray(o),'Expected object');return o;}
  function fields(o,names){object(o);const expected=names.split(' '),actual=Object.keys(o);requireValue(actual.length===expected.length&&expected.every(k=>Object.hasOwn(o,k)),'Missing or unknown fields: '+names);return o;}
  function array(a,max){requireValue(Array.isArray(a)&&a.length<=max,'Expected bounded array');return a;}
  function integer(n,lo=-2147483648,hi=2147483647){requireValue(typeof n==='number'&&Number.isInteger(n)&&n>=lo&&n<=hi,'Expected bounded integer');}
  function member(s,values,why){requireValue(values.has(s),'Unknown '+why);}
  function strings(a,max,resources=false){array(a,max);const seen=new Set();for(const s of a){text(s);if(resources)resource(s);requireValue(!seen.has(s),'Duplicate list identity');seen.add(s);}}
  function types(o){member(o.category,CATEGORIES,'category');member(o.archetype,ARCHETYPES,'archetype');member(o.atmosphere,ATMOSPHERES,'atmosphere');}
  function temperature(t){finite(t);requireValue(t>=-273.15,'Below absolute zero');}
  function provenance(o){fields(o,'basis sources note');member(o.basis,BASES,'provenance basis');strings(o.sources,32);text(o.note,4096);requireValue(!['measured','inferred'].includes(o.basis)||o.sources.length>0,'Measured/inferred data need a source');}
  function position(o){fields(o,'anchorXLy anchorYLy anchorZLy offsetXKm offsetYKm offsetZKm');finite(...Object.values(o));}
  function profile(o){fields(o,'kind massSolar radiusKm tempK magneticGauss luminositySolar');member(o.kind,KINDS,'host kind');positive(o.massSolar);positive(o.radiusKm);nonnegative(o.tempK,o.magneticGauss);if(o.luminositySolar!==null)nonnegative(o.luminositySolar);}
  function ref(o){object(o);switch(o.type){case'root':fields(o,'type');break;case'component':fields(o,'type systemId componentId');resource(o.systemId);text(o.componentId);break;case'attachment':fields(o,'type attachmentId');text(o.attachmentId);break;case'barycentre':fields(o,'type leftHostId rightHostId');resource(o.leftHostId);resource(o.rightHostId);requireValue(o.leftHostId!==o.rightHostId,'Identical children');break;default:fail('Unknown ref type');}}
  function refKey(r){return JSON.stringify([r.type,r.systemId??null,r.componentId??null,r.attachmentId??null,r.leftHostId??null,r.rightHostId??null]);}
  function keplerTicks(a,h,m){positive(a);positive(h);positive(m);positive(h+m);const p=REAL_YEAR_TICKS*a*Math.sqrt(a)/Math.sqrt(h+m);positive(p);return p;}
  function elements(o){
    fields(o,'meanRadiusAu semiMajorAxisAu eccentricity inclinationDeg ascendingNodeDeg argumentPeriapsisDeg initialMeanAnomaly epochTicks periodTicks realPeriodTicks hostMassSolar bodyMassSolar frame');
    positive(o.meanRadiusAu);positive(o.semiMajorAxisAu);interval(o.eccentricity,0,1,false);interval(o.inclinationDeg,0,180);
    interval(o.ascendingNodeDeg,0,360,false);interval(o.argumentPeriapsisDeg,0,360,false);interval(o.initialMeanAnomaly,0,Math.PI*2,false);
    finite(o.epochTicks);positive(o.periodTicks);positive(o.realPeriodTicks);positive(o.hostMassSolar);positive(o.bodyMassSolar);
    requireValue(o.frame===FRAME,'Unknown frame');close(o.realPeriodTicks,keplerTicks(o.semiMajorAxisAu,o.hostMassSolar,o.bodyMassSolar),'Kepler mass/period mismatch');
    positive(o.semiMajorAxisAu*(1-o.eccentricity));positive(o.semiMajorAxisAu*(1+o.eccentricity));
  }
  function host(o){fields(o,'id ref profile position binaryOrbit provenance');resource(o.id);ref(o.ref);provenance(o.provenance);if(o.ref.type==='barycentre'){requireValue(o.profile===null&&o.binaryOrbit!==null,'Binary payload');elements(o.binaryOrbit);}else{profile(o.profile);requireValue(o.binaryOrbit===null,'Leaf has binary orbit');if(o.ref.type!=='root')requireValue(o.position===null,'External position belongs to snapshot');}if(o.position!==null)position(o.position);}
  function aerosol(o){fields(o,'tau550 angstrom ssa phaseG scaleHeight tint');nonnegative(o.tau550,o.scaleHeight);interval(o.angstrom,-.5,5);interval(o.ssa,0,1);interval(o.phaseG,-.9,.95);integer(o.tint,0,0xffffff);}
  function palette(o){fields(o,'zenith horizon sunset sunGlow twilight night fog cloud brightness starVisibility');for(const k of 'zenith horizon sunset sunGlow twilight night fog cloud'.split(' '))integer(o[k],0,0xffffff);nonnegative(o.brightness);interval(o.starVisibility,0,1);}
  function gas(o){fields(o,'formula fraction');requireValue(typeof o.formula==='string'&&/^[A-Z][A-Z0-9]{0,31}$/.test(o.formula),'Invalid gas');interval(o.fraction,0,1);}
  function moon(o){
    fields(o,'index name distanceKm radiusKm gravity tiltDeg yawDeg periodTicks phaseOffset category archetype atmosphere composition biomes radiation temperatureC');
    integer(o.index,0,MAX_MOONS-1);text(o.name,512);positive(o.distanceKm);positive(o.radiusKm);positive(o.gravity);
    interval(o.tiltDeg,-180,180);interval(o.yawDeg,-360,360);seed(o.periodTicks);requireValue(BigInt(o.periodTicks)>0n,'Moon period');interval(o.phaseOffset,0,1,false);
    types(o);strings(o.composition,64);strings(o.biomes,128,true);nonnegative(o.radiation);temperature(o.temperatureC);
  }
  function body(o){
    fields(o,'id designation name category orbitAu diameterEarth gravity temperatureC atmosphere composition baseRadiation radiation magneticGauss moons rings biomes distanceMark seed archetype aerosol palette gases moonSpecs orbitHost orbitalElements');
    resource(o.id);requireValue(!/_moon_[0-9]+$/.test(o.id),'Planet id collides with moon addressing');text(o.designation,512);text(o.name,512);types(o);
    positive(o.orbitAu);positive(o.diameterEarth);finite(o.gravity,o.distanceMark);requireValue(o.gravity>=.2,'Native would clamp gravity');temperature(o.temperatureC);
    strings(o.composition,64);nonnegative(o.baseRadiation,o.radiation,o.magneticGauss);integer(o.moons,0,MAX_MOONS);
    requireValue(typeof o.rings==='boolean','Expected rings boolean');strings(o.biomes,128,true);seed(o.seed);aerosol(o.aerosol);palette(o.palette);
    array(o.gases,64).forEach(gas);array(o.moonSpecs,MAX_MOONS).forEach(moon);
    const formulas=new Set();let total=0;for(const g of o.gases){requireValue(!formulas.has(g.formula),'Duplicate gas');formulas.add(g.formula);total+=g.fraction;}
    requireValue(!o.gases.length||Math.abs(total-1)<=1e-6,'Fractions already normalized');requireValue(o.moons===o.moonSpecs.length,'Moon count mismatch');
    o.moonSpecs.forEach((m,i)=>{requireValue(m.index===i,'Moon order/indices');requireValue(m.distanceKm>EARTH_RADIUS_KM*o.diameterEarth+m.radiusKm,'Moon intersects parent');});
    resource(o.orbitHost);requireValue(/^[A-Za-z0-9_:-]+$/.test(o.orbitHost),'Native orbitHost identity');elements(o.orbitalElements);close(o.orbitAu,o.orbitalElements.meanRadiusAu,'Mean orbit mismatch');
  }
  function planet(o){fields(o,'hostId massSolar body provenance');resource(o.hostId);positive(o.massSolar);body(o.body);provenance(o.provenance);requireValue(o.hostId===o.body.orbitHost,'Body host mismatch');close(o.massSolar,o.body.orbitalElements.bodyMassSolar,'Body mass/elements mismatch');close(o.massSolar,o.body.gravity*o.body.diameterEarth*o.body.diameterEarth/EARTHS_PER_SUN,'Explicit mass vs native gravity/radius');}
  function validateGraph(s){
    const index=new Map(),refs=new Set(),parents=new Map();
    for(const h of s.hosts){requireValue(!index.has(h.id),'Duplicate host id');index.set(h.id,h);if(h.ref.type!=='root'){const key=refKey(h.ref);requireValue(!refs.has(key),'Duplicate host reference');refs.add(key);}}
    for(const h of s.hosts)if(h.ref.type==='barycentre')for(const id of [h.ref.leftHostId,h.ref.rightHostId]){const c=index.get(id);requireValue(c!==undefined,'Dangling binary child');requireValue(c.ref.type==='root'||c.ref.type==='barycentre','Cannot silently reparent external snapshot host');requireValue(!parents.has(id),'Multiple parents');parents.set(id,h.id);}
    function visit(id,path,depth){requireValue(depth<=MAX_DEPTH&&!path.has(id),'Graph cycle/depth');path.add(id);const r=index.get(id).ref;if(r.type==='barycentre'){visit(r.leftHostId,path,depth+1);visit(r.rightHostId,path,depth+1);}path.delete(id);}
    s.hosts.forEach(h=>visit(h.id,new Set(),0));
    function mass(h){if(h.ref.type!=='barycentre')return h.profile.massSolar;const m=mass(index.get(h.ref.leftHostId))+mass(index.get(h.ref.rightHostId));positive(m);return m;}
    function compact(h){return h.ref.type==='barycentre'?compact(index.get(h.ref.leftHostId))||compact(index.get(h.ref.rightHostId)):['neutron_star','pulsar'].includes(h.profile.kind);}
    function envelope(h){if(h.ref.type!=='barycentre')return h.profile.radiusKm;const l=index.get(h.ref.leftHostId),r=index.get(h.ref.rightHostId),lm=mass(l),rm=mass(r),apo=h.binaryOrbit.semiMajorAxisAu*(1+h.binaryOrbit.eccentricity)*KM_PER_AU;positive(apo);return Math.max(envelope(l)+apo*(rm/(lm+rm)),envelope(r)+apo*(lm/(lm+rm)));}
    for(const h of s.hosts){if(['root','barycentre'].includes(h.ref.type))requireValue(parents.has(h.id)?h.position===null:h.position!==null,'Only an owned graph root has a position');if(h.ref.type==='barycentre'){const l=index.get(h.ref.leftHostId),r=index.get(h.ref.rightHostId),o=h.binaryOrbit;close(o.hostMassSolar,mass(l),'Binary left mass');close(o.bodyMassSolar,mass(r),'Binary right mass');requireValue(o.semiMajorAxisAu*(1-o.eccentricity)*KM_PER_AU>envelope(l)+envelope(r),'Binary envelopes intersect');}}
    const dimensions=new Set(),designations=new Set();
    for(const p of s.planets){const h=index.get(p.hostId),o=p.body.orbitalElements;requireValue(h!==undefined,'Unknown host');requireValue(compact(h),'Host contains no NS/PULSAR');close(o.hostMassSolar,mass(h),'Planet host mass');requireValue(o.semiMajorAxisAu*(1-o.eccentricity)*KM_PER_AU>envelope(h)+p.body.diameterEarth*EARTH_RADIUS_KM,'Planet intersects host envelope');requireValue(!index.has(p.body.id)&&!dimensions.has(p.body.id),'Duplicate planet/host/dimension');dimensions.add(p.body.id);const designation=JSON.stringify([p.hostId,p.body.designation]);requireValue(!designations.has(designation),'Duplicate host designation');designations.add(designation);for(const m of p.body.moonSpecs){const id=p.body.id+'_moon_'+m.index;requireValue(!index.has(id)&&!dimensions.has(id),'Duplicate moon/host dimension');dimensions.add(id);}}
  }
  function validateBindings(s,bindings){
    fields(bindings,'worldSeed externalHosts occupiedDimensionIds');seed(bindings.worldSeed);requireValue(s.worldSeed===bindings.worldSeed,'Wrong world seed');
    const external=new Map();for(const e of array(bindings.externalHosts,MAX_HOSTS*4)){fields(e,'ref profile');ref(e.ref);profile(e.profile);requireValue(['component','attachment'].includes(e.ref.type),'External ref kind');const k=refKey(e.ref);requireValue(!external.has(k),'Duplicate external identity');external.set(k,e.profile);}
    strings(bindings.occupiedDimensionIds,MAX_VALUES,true);const occupied=new Set(bindings.occupiedDimensionIds);
    for(const h of s.hosts)if(['component','attachment'].includes(h.ref.type)){const expected=external.get(refKey(h.ref));requireValue(expected&&Object.keys(h.profile).every(k=>h.profile[k]===expected[k]),'External ref missing or profile differs');}
    for(const p of s.planets){requireValue(!occupied.has(p.body.id),'Dimension collides with base');for(const m of p.body.moonSpecs)requireValue(!occupied.has(p.body.id+'_moon_'+m.index),'Moon collides with base');}
  }
  function deepFreeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(deepFreeze);Object.freeze(o);}return o;}
  function copy(value,depth=0,count={n:0}){
    requireValue(depth<=MAX_DEPTH&&++count.n<=MAX_VALUES,'Object depth/count');if(value===null||typeof value==='boolean')return value;if(typeof value==='number'){finite(value);return value;}if(typeof value==='string'){unicode(value);return value;}if(Array.isArray(value))return value.map(v=>copy(v,depth+1,count));
    requireValue(value&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value)),'Expected plain data');const out=Object.create(null);
    for(const key of Reflect.ownKeys(value)){requireValue(typeof key==='string','Symbol key');unicode(key);const d=Object.getOwnPropertyDescriptor(value,key);requireValue(d.enumerable&&Object.hasOwn(d,'value'),'Accessors/non-enumerable data not supported');out[key]=copy(d.value,depth+1,count);}return out;
  }
  function parseStrict(input,rootMembers=null){
    requireValue(typeof input==='string'&&input.length<=MAX_CHARS,'JSON size');let i=0,count=0;const number=/-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
    const ws=()=>{while(i<input.length&&/[\x20\x09\x0a\x0d]/.test(input[i]))i++;};
    function string(){const start=i++;let escaped=false;while(i<input.length){const c=input[i++];if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"'){const s=JSON.parse(input.slice(start,i));unicode(s);return s;}}fail('Unterminated JSON string');}
    function value(depth){requireValue(depth<=MAX_DEPTH&&++count<=MAX_VALUES,'JSON depth/count');ws();const c=input[i];if(c==='"')return string();
      if(c==='{'){i++;ws();const o=Object.create(null);if(input[i]==='}'){i++;return o;}for(;;){ws();requireValue(input[i]==='"','Expected key');const key=string();requireValue(!Object.hasOwn(o,key),'Duplicate JSON key');ws();requireValue(input[i++]===':','Expected colon');ws();const start=i;o[key]=value(depth+1);if(depth===0&&rootMembers!==null)rootMembers.set(key,input.slice(start,i));ws();const delimiter=input[i++];if(delimiter==='}')return o;requireValue(delimiter===',','Expected comma');}}
      if(c==='['){i++;ws();const a=[];if(input[i]===']'){i++;return a;}for(;;){a.push(value(depth+1));ws();const d=input[i++];if(d===']')return a;requireValue(d===',','Expected array comma');}}
      for(const [word,result] of [['true',true],['false',false],['null',null]])if(input.startsWith(word,i)){i+=word.length;return result;}
      number.lastIndex=i;const m=number.exec(input);requireValue(m&&m[0].length<=128,'Invalid JSON value');i=number.lastIndex;const n=Number(m[0]);finite(n);return n;
    }
    const result=value(0);ws();requireValue(i===input.length,'Trailing JSON');return result;
  }
  function createSection(input,bindings){const s=copy(input);fields(s,'schema worldSeed hosts planets');requireValue(s.schema===SCHEMA,'Unknown schema');seed(s.worldSeed);array(s.hosts,MAX_HOSTS).forEach(host);array(s.planets,MAX_PLANETS).forEach(planet);validateGraph(s);validateBindings(s,bindings);return deepFreeze(s);}
  function emptyBindings(worldSeed){seed(worldSeed);return deepFreeze({worldSeed,externalHosts:[],occupiedDimensionIds:[]});}
  function decodeSection(json,bindings){return createSection(parseStrict(json),bindings);}
  function decodeOuter(json,bindings){const o=object(parseStrict(json));return Object.hasOwn(o,FIELD)?deepFreeze({present:true,section:createSection(o[FIELD],bindings)}):deepFreeze({present:false,section:null});}
  function encodeSection(s,bindings){return JSON.stringify(createSection(s,bindings));}
  function encodeOuter(original,wrapper,bindings){const members=new Map();object(parseStrict(original,members));fields(wrapper,'present section');requireValue(typeof wrapper.present==='boolean','Presence boolean');if(wrapper.present)members.set(FIELD,JSON.stringify(createSection(wrapper.section,bindings)));else{requireValue(wrapper.section===null,'Absent wrapper has data');members.delete(FIELD);}return '{'+[...members].map(([key,raw])=>JSON.stringify(key)+':'+raw).join(',')+'}';}
  function assess(s){object(s);return deepFreeze({status:'requiresDynamics',reasons:['Explicit Kepler records are not an N-body integration','Roche/Hill/domain and external perturbations need a separately evidenced model']});}
  return Object.freeze({SCHEMA,FIELD,FRAME,REAL_YEAR_TICKS,KM_PER_AU,EARTHS_PER_SUN,EARTH_RADIUS_KM,MAX_HOSTS,MAX_PLANETS,MAX_MOONS,parseStrict,createSection,emptyBindings,decodeSection,decodeOuter,encodeSection,encodeOuter,validateBindings,keplerTicks,assess});
});
