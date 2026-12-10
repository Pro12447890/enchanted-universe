/* Pure opt-in compact population; matching space/CompactPopulation.java.
 * Does not register itself in generators, StarClass, hierarchy, saves, or rendering.
 * Percentages are synthesis settings, never measured per-seed frequencies.
 * WD nominal: .6 M_sun/.009 R_sun/10000 K/1e6 G; caller may supply its real M/R/T/B.
 * NS/pulsar model: 1.4 M_sun/12 km/1e6 K/1e12 G, without magnetar field effects.
 * microBH mass must be supplied: radius is Schwarzschild, temperature is Hawking,
 * idealized nonrotating/no accretion/no assigned magnetic field. No random palette.
 * Caller envelopes use same-host peri/apo, optional innermost planet and host Hill
 * radius. The .25 planet/.30 Hill margins and BH Roche/3.5 Hill screens are analytic
 * approximations, not N-body proofs. Caller supplies large BH distance bounds.
 * fixed_primary_visual is only a scene rule: physical two-body total mass still
 * controls the period. BH tracks are independent barycentric pairs, not a many-body
 * integration. No event/count is rerolled if the envelope produces no_room.
 * relativeAu is host-to-secondary separation in AU. primaryAu/companionAu are pair-
 * barycentre offsets in barycentric mode, or fixed-host offsets in visual mode.
 * Callers explicitly choose the frame before adding system/galactic positions. */
(function(root){'use strict';
 const VERSION='compact-population-v1',SCHEMA='eu.compact-attachment.v1';
 const FIXED_PRIMARY_VISUAL='fixed_primary_visual',BARYCENTRIC='barycentric',COMPACT_COMPANION='compact_companion',BH_HOST_STAR='bh_host_star';
 const COMPACT_EVENT=.003,AU_KM=149597870.7,SOLAR_RADIUS_KM=695700,RS_KM_PER_SOLAR_MASS=2.95325008,HAWKING_K_PER_INVERSE_SOLAR_MASS=6.169e-8;
 const TAU=2*Math.PI,REAL_YEAR_TICKS=8766000,MAP_YEAR_TICKS=TAU/.04*20,HILL_SPACING=3.5;
 const Kind=Object.freeze({MICRO_BLACK_HOLE:'micro_black_hole',WHITE_DWARF:'white_dwarf',NEUTRON_STAR:'neutron_star',PULSAR:'pulsar',STAR:'star',BLACK_HOLE:'black_hole'});
 const kinds=new Set(Object.values(Kind)),isHole=k=>k===Kind.MICRO_BLACK_HOLE||k===Kind.BLACK_HOLE;
 const invalid=why=>{throw new Error(why);};
 function finite(v,field){if(typeof v!=='number'||!Number.isFinite(v))invalid('Non-finite '+field);}
 function positive(v,field){finite(v,field);if(v<=0)invalid('Non-positive '+field);}
 function nonnegative(v,field){finite(v,field);if(v<0)invalid('Negative '+field);}
 function range(v,min,max,field){finite(v,field);if(v<min||v>=max)invalid('Out-of-range '+field);}
 function text(s,field){if(typeof s!=='string'||!s.trim()||s.length>8192)invalid('Invalid '+field);}
 function canonicalSeed(value){
  if(typeof value==='number'&&!Number.isSafeInteger(value))invalid('Seed Number must be a safe integer; use a signed64 string');
  if(!['bigint','number','string'].includes(typeof value)||!/^[-+]?[0-9]+$/.test(String(value)))invalid('Expected signed64 decimal seed');
  const n=BigInt(value);if(n<-(1n<<63n)||n>=(1n<<63n))invalid('Seed outside signed64');return n.toString();
 }
 function keys(o,names){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==names.length||!names.every(k=>Object.hasOwn(o,k)))invalid('Unexpected/missing JSON fields');}
 function frame(s){return s.length+':'+s;}
 function featureKey(seed,systemId,componentId,salt){text(systemId,'systemId');text(componentId,'componentId');text(salt,'salt');return VERSION+'|'+canonicalSeed(seed)+'|'+frame(systemId)+'|'+frame(componentId)+'|'+frame(salt);}
 function unit(seed,systemId,componentId,salt){
  const value=featureKey(seed,systemId,componentId,salt);let h=0x811c9dc5;
  for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),0x01000193);
  h^=h>>>16;h=Math.imul(h,0x7feb352d);h^=h>>>15;h=Math.imul(h,0x846ca68b);h^=h>>>16;return(h>>>0)/4294967296;
 }
 function kindForRoll(eventRoll,kindRoll){range(eventRoll,0,1,'roll');range(kindRoll,0,1,'roll');return eventRoll>=COMPACT_EVENT?null:kindRoll<.4?Kind.MICRO_BLACK_HOLE:kindRoll<.5?Kind.WHITE_DWARF:kindRoll<.6?Kind.NEUTRON_STAR:Kind.PULSAR;}
 function decide(seed,systemId,componentId){const eventRoll=unit(seed,systemId,componentId,'compact-event'),kindRoll=unit(seed,systemId,componentId,'compact-kind');return Object.freeze({key:featureKey(seed,systemId,componentId,'compact'),eventRoll,kindRoll,kind:kindForRoll(eventRoll,kindRoll)});}
 function blackHoleCountForRoll(value){range(value,0,1,'roll');return value<.14?1:value<.17?2:value<.19?3:value<.20?4:value<.205?5:0;}
 function blackHoleStarCount(seed,systemId,componentId){return blackHoleCountForRoll(unit(seed,systemId,componentId,'bh-star-count'));}
 function schwarzschildKm(massSolar){positive(massSolar,'massSolar');const r=RS_KM_PER_SOLAR_MASS*massSolar;positive(r,'Schwarzschild radius');return r;}
 function Profile(kind,massSolar,radiusKm,tempK,magneticGauss){
  if(!kinds.has(kind))invalid('Unknown kind');positive(massSolar,'massSolar');positive(radiusKm,'radiusKm');nonnegative(tempK,'tempK');nonnegative(magneticGauss,'magneticGauss');
  if(isHole(kind)&&Math.abs(radiusKm-schwarzschildKm(massSolar))>schwarzschildKm(massSolar)*1e-12)invalid('BH radius must equal Schwarzschild radius');
  return Object.freeze({kind,massSolar,radiusKm,tempK,magneticGauss});
 }
 function checkedProfile(p){if(!p)invalid('Profile required');return Profile(p.kind,p.massSolar,p.radiusKm,p.tempK,p.magneticGauss);}
 function blackHoleProfile(massSolar){return Profile(Kind.BLACK_HOLE,massSolar,schwarzschildKm(massSolar),HAWKING_K_PER_INVERSE_SOLAR_MASS/massSolar,0);}
 function compactProfile(kind,whiteDwarfOverride,microBlackHoleMassSolar){
  if(kind===Kind.MICRO_BLACK_HOLE)return Profile(kind,microBlackHoleMassSolar,schwarzschildKm(microBlackHoleMassSolar),HAWKING_K_PER_INVERSE_SOLAR_MASS/microBlackHoleMassSolar,0);
  if(kind===Kind.WHITE_DWARF){if(whiteDwarfOverride!=null){if(whiteDwarfOverride.kind!==kind)invalid('WD override kind');return checkedProfile(whiteDwarfOverride);}return Profile(kind,.6,.009*SOLAR_RADIUS_KM,10000,1e6);}
  if(kind===Kind.NEUTRON_STAR||kind===Kind.PULSAR)return Profile(kind,1.4,12,1e6,1e12);invalid('Not a compact-event kind');
 }
 function CompanionEnvelope(minPericenterAu,maxApocenterAu,innerSameHostPlanetPericenterAu=null,hostHillRadiusAu=null){
  nonnegative(minPericenterAu,'minPericenterAu');positive(maxApocenterAu,'maxApocenterAu');
  if(innerSameHostPlanetPericenterAu!=null)positive(innerSameHostPlanetPericenterAu,'innerSameHostPlanetPericenterAu');if(hostHillRadiusAu!=null)positive(hostHillRadiusAu,'hostHillRadiusAu');
  return Object.freeze({minPericenterAu,maxApocenterAu,innerSameHostPlanetPericenterAu,hostHillRadiusAu});
 }
 function BlackHoleEnvelope(minPericenterAu,maxApocenterAu,minRadialGapAu){nonnegative(minPericenterAu,'minPericenterAu');positive(maxApocenterAu,'maxApocenterAu');positive(minRadialGapAu,'minRadialGapAu');return Object.freeze({minPericenterAu,maxApocenterAu,minRadialGapAu});}
 const orbitFields=['semiMajorAu','eccentricity','inclinationDeg','ascendingNodeDeg','argumentPeriapsisDeg','initialMeanAnomaly','epochTicks','hostMassSolar','secondaryMassSolar','sceneModel'];
 function Orbit(semiMajorAu,eccentricity,inclinationDeg,ascendingNodeDeg,argumentPeriapsisDeg,initialMeanAnomaly,epochTicks,hostMassSolar,secondaryMassSolar,sceneModel){
  positive(semiMajorAu,'semiMajorAu');range(eccentricity,0,1,'eccentricity');finite(inclinationDeg,'inclinationDeg');if(inclinationDeg<0||inclinationDeg>180)invalid('inclinationDeg');
  range(ascendingNodeDeg,0,360,'ascendingNodeDeg');range(argumentPeriapsisDeg,0,360,'argumentPeriapsisDeg');range(initialMeanAnomaly,0,TAU,'initialMeanAnomaly');finite(epochTicks,'epochTicks');
  positive(hostMassSolar,'hostMassSolar');positive(secondaryMassSolar,'secondaryMassSolar');positive(hostMassSolar+secondaryMassSolar,'total mass');
  if(![FIXED_PRIMARY_VISUAL,BARYCENTRIC].includes(sceneModel))invalid('Unknown sceneModel');
  positive(REAL_YEAR_TICKS*semiMajorAu*Math.sqrt(semiMajorAu)/Math.sqrt(hostMassSolar+secondaryMassSolar),'real period');positive(MAP_YEAR_TICKS*Math.sqrt(semiMajorAu)/Math.sqrt(hostMassSolar+secondaryMassSolar),'map period');
  return Object.freeze({semiMajorAu,eccentricity,inclinationDeg,ascendingNodeDeg,argumentPeriapsisDeg,initialMeanAnomaly,epochTicks,hostMassSolar,secondaryMassSolar,sceneModel});
 }
 const checkedOrbit=o=>{if(!o)invalid('Orbit required');return Orbit(...orbitFields.map(k=>o[k]));};
 const pericenterAu=o=>o.semiMajorAu*(1-o.eccentricity),apocenterAu=o=>o.semiMajorAu*(1+o.eccentricity);
 function attachment(seed,system,component,role,ordinal,profile,orbit){const worldSeed=canonicalSeed(seed),key=featureKey(worldSeed,system,component,role+':'+ordinal);return fromJson({schema:SCHEMA,worldSeed,key,id:key+'|'+profile.kind,hostSystemId:system,hostComponentId:component,role,ordinal,profile,orbit});}
 // Canonical axes avoid amplified log/exp rounding differences over very long map clocks.
 const logMix=(a,b,t)=>{const value=Math.exp(Math.log(a)+(Math.log(b)-Math.log(a))*t),scale=Math.pow(10,11-Math.floor(Math.log10(value))),rounded=Math.floor(value*scale+.5)/scale;return Math.max(a,Math.min(b,rounded));};
 function makeOrbit(seed,system,component,salt,a,e,hm,sm,scene,maxInclination){return Orbit(a,e,maxInclination*unit(seed,system,component,salt+'|incl'),360*unit(seed,system,component,salt+'|node'),360*unit(seed,system,component,salt+'|arg'),TAU*unit(seed,system,component,salt+'|phase'),0,hm,sm,scene);}
 function planCompact(seed,systemId,componentId,host,envelope,whiteDwarfOverride,microBlackHoleMassSolar){
  host=checkedProfile(host);if(!envelope)invalid('Envelope required');envelope=CompanionEnvelope(envelope.minPericenterAu,envelope.maxApocenterAu,envelope.innerSameHostPlanetPericenterAu,envelope.hostHillRadiusAu);
  if(isHole(host.kind))invalid('Compact event requires a stellar host');positive(microBlackHoleMassSolar,'microBlackHoleMassSolar');if(whiteDwarfOverride!=null){whiteDwarfOverride=checkedProfile(whiteDwarfOverride);if(whiteDwarfOverride.kind!==Kind.WHITE_DWARF)invalid('WD override kind');}
  const decision=decide(seed,systemId,componentId);if(!decision.kind)return Object.freeze({decision,status:'no_event',attachment:null});
  const a=placeCompact(seed,systemId,componentId,host,compactProfile(decision.kind,whiteDwarfOverride,microBlackHoleMassSolar),envelope);
  return Object.freeze({decision,status:a?'placed':'no_room',attachment:a});
 }
 function placeCompact(seed,systemId,componentId,host,profile,envelope){
  host=checkedProfile(host);profile=checkedProfile(profile);if(!envelope)invalid('Envelope required');envelope=CompanionEnvelope(envelope.minPericenterAu,envelope.maxApocenterAu,envelope.innerSameHostPlanetPericenterAu,envelope.hostHillRadiusAu);
  if(isHole(host.kind)||profile.kind===Kind.STAR||profile.kind===Kind.BLACK_HOLE)invalid('Invalid compact host/kind');
  const min=Math.max(envelope.minPericenterAu,3*(host.radiusKm+profile.radiusKm)/AU_KM);let max=envelope.maxApocenterAu;
  if(envelope.innerSameHostPlanetPericenterAu!=null)max=Math.min(max,.25*envelope.innerSameHostPlanetPericenterAu);if(envelope.hostHillRadiusAu!=null)max=Math.min(max,.30*envelope.hostHillRadiusAu);
  const e=.02+.38*unit(seed,systemId,componentId,'compact-orbit|e'),lo=min/(1-e),hi=max/(1+e);if(!(hi>=lo))return null;
  const a=logMix(lo,hi,unit(seed,systemId,componentId,'compact-orbit|axis')),orbit=makeOrbit(seed,systemId,componentId,'compact-orbit',a,e,host.massSolar,profile.massSolar,FIXED_PRIMARY_VISUAL,18);
  return attachment(seed,systemId,componentId,COMPACT_COMPANION,0,profile,orbit);
 }
 function blackHoleMinPericenterAu(hole,star){hole=checkedProfile(hole);star=checkedProfile(star);if(!isHole(hole.kind)||isHole(star.kind))invalid('BH and stellar profiles required');const tidal=1.5*2.44*star.radiusKm*Math.cbrt(hole.massSolar/star.massSolar),bound=Math.max(6*hole.radiusKm,tidal)/AU_KM;positive(bound,'BH clearance');return bound;}
 const bhHill=(h,a,b)=>HILL_SPACING*.5*Math.cbrt((a.massSolar+b.massSolar)/(3*h.massSolar));
 const bhGap=(a,b,e)=>e.minRadialGapAu+(a.radiusKm+b.radiusKm)/AU_KM;
 function bhNext(h,stars,es,i,previous,envelope){const k=bhHill(h,stars[i-1],stars[i]),den=1-es[i]-k;return den<=0?Infinity:(previous*(1+es[i-1]+k)+bhGap(stars[i-1],stars[i],envelope))/den;}
 function blackHolePlan(requestedCount,status,attachments){return Object.freeze({requestedCount,status,attachments:Object.freeze(attachments)});}
 function planBlackHoleStars(seed,systemId,componentId,hole,stellarCandidates,envelope){
  hole=checkedProfile(hole);if(!Array.isArray(stellarCandidates)||!envelope)invalid('Candidates/envelope required');if(!isHole(hole.kind))invalid('BH host required');envelope=BlackHoleEnvelope(envelope.minPericenterAu,envelope.maxApocenterAu,envelope.minRadialGapAu);
  const count=blackHoleStarCount(seed,systemId,componentId);if(!count)return blackHolePlan(0,'no_event',[]);if(stellarCandidates.length<count)invalid('Caller must supply requested stellar profiles');
  const stars=stellarCandidates.slice(0,count).map(checkedProfile),es=[],lower=[],upper=[];
  for(let i=0;i<count;i++){
   const star=stars[i];if(isHole(star.kind))invalid('Stellar candidate is a BH');es[i]=.35+.50*unit(seed,systemId,componentId,'bh-orbit|'+i+'|e');lower[i]=Math.max(envelope.minPericenterAu,blackHoleMinPericenterAu(hole,star))/(1-es[i]);upper[i]=envelope.maxApocenterAu/(1+es[i]);if(i>0)lower[i]=Math.max(lower[i],bhNext(hole,stars,es,i,lower[i-1],envelope));
  }
  for(let i=count-2;i>=0;i--){const k=bhHill(hole,stars[i],stars[i+1]),gap=bhGap(stars[i],stars[i+1],envelope);upper[i]=Math.min(upper[i],(upper[i+1]*(1-es[i+1]-k)-gap)/(1+es[i]+k));}
  for(let i=0;i<count;i++)if(!Number.isFinite(lower[i])||upper[i]<lower[i])return blackHolePlan(count,'no_room',[]);
  const out=[];let previous=0;
  for(let i=0;i<count;i++){
   const lo=i===0?lower[i]:Math.max(lower[i],bhNext(hole,stars,es,i,previous,envelope));if(upper[i]<lo)return blackHolePlan(count,'no_room',[]);
   const a=logMix(lo,upper[i],.20+.35*unit(seed,systemId,componentId,'bh-orbit|'+i+'|axis'));previous=a;const star=stars[i],orbit=makeOrbit(seed,systemId,componentId,'bh-orbit|'+i,a,es[i],hole.massSolar,star.massSolar,BARYCENTRIC,85);out.push(attachment(seed,systemId,componentId,BH_HOST_STAR,i,star,orbit));
  }return blackHolePlan(count,'placed',out);
 }
 function periodTicks(value,realistic){const o=value.orbit||value;return(realistic?REAL_YEAR_TICKS*o.semiMajorAu*Math.sqrt(o.semiMajorAu):MAP_YEAR_TICKS*Math.sqrt(o.semiMajorAu))/Math.sqrt(o.hostMassSolar+o.secondaryMassSolar);}
 const wrap=x=>x-Math.floor(x/TAU)*TAU;
 function at(value,ticks,realistic){
  const o=checkedOrbit(value.orbit||value);finite(ticks,'ticks');finite(ticks-o.epochTicks,'ticks minus epoch');const period=periodTicks(o,realistic),mean=wrap(o.initialMeanAnomaly+TAU*((ticks-o.epochTicks)%period)/period),e=o.eccentricity;let E=e<.8?mean+e*Math.sin(mean):Math.PI;
  for(let i=0;i<24;i++){const d=(E-e*Math.sin(E)-mean)/(1-e*Math.cos(E));E-=d;if(Math.abs(d)<1e-13)break;}
  const x=o.semiMajorAu*(Math.cos(E)-e),z=o.semiMajorAu*Math.sqrt(1-e*e)*Math.sin(E),arg=o.argumentPeriapsisDeg*Math.PI/180,inc=o.inclinationDeg*Math.PI/180,node=o.ascendingNodeDeg*Math.PI/180,xx=x*Math.cos(arg)-z*Math.sin(arg),zz=x*Math.sin(arg)+z*Math.cos(arg),zp=zz*Math.cos(inc);
  const relativeAu=Object.freeze({x:xx*Math.cos(node)-zp*Math.sin(node),y:zz*Math.sin(inc),z:xx*Math.sin(node)+zp*Math.cos(node)}),scale=k=>Object.freeze({x:relativeAu.x*k,y:relativeAu.y*k,z:relativeAu.z*k});
  return Object.freeze({periodTicks:period,relativeAu,primaryAu:o.sceneModel===FIXED_PRIMARY_VISUAL?Object.freeze({x:0,y:0,z:0}):scale(-o.secondaryMassSolar/(o.hostMassSolar+o.secondaryMassSolar)),companionAu:o.sceneModel===FIXED_PRIMARY_VISUAL?relativeAu:scale(o.hostMassSolar/(o.hostMassSolar+o.secondaryMassSolar))});
 }
 const profileFields=['kind','massSolar','radiusKm','tempK','magneticGauss'],attachmentFields=['schema','worldSeed','key','id','hostSystemId','hostComponentId','role','ordinal','profile','orbit'];
 function fromJson(j){
  keys(j,attachmentFields);keys(j.profile,profileFields);keys(j.orbit,orbitFields);
  for(const name of ['schema','worldSeed','key','id','hostSystemId','hostComponentId','role'])if(typeof j[name]!=='string')invalid('Expected string '+name);
  if(j.schema!==SCHEMA)invalid('Unknown schema');const worldSeed=canonicalSeed(j.worldSeed);text(j.hostSystemId,'hostSystemId');text(j.hostComponentId,'hostComponentId');
  if(![COMPACT_COMPANION,BH_HOST_STAR].includes(j.role))invalid('Unknown attachment role');if(!Number.isInteger(j.ordinal)||j.ordinal<0||j.ordinal>4||(j.role===COMPACT_COMPANION&&j.ordinal!==0))invalid('Invalid ordinal');
  const profile=checkedProfile(j.profile),orbit=checkedOrbit(j.orbit);if(orbit.secondaryMassSolar!==profile.massSolar)invalid('Secondary mass/profile mismatch');
  if(j.role===COMPACT_COMPANION&&(profile.kind===Kind.STAR||profile.kind===Kind.BLACK_HOLE||orbit.sceneModel!==FIXED_PRIMARY_VISUAL))invalid('Invalid compact attachment');
  if(j.role===BH_HOST_STAR&&(isHole(profile.kind)||orbit.sceneModel!==BARYCENTRIC))invalid('Invalid BH stellar attachment');
  const expected=featureKey(worldSeed,j.hostSystemId,j.hostComponentId,j.role+':'+j.ordinal);if(j.key!==expected||j.id!==j.key+'|'+profile.kind)invalid('Attachment identity mismatch');
  return Object.freeze({schema:SCHEMA,worldSeed,key:j.key,id:j.id,hostSystemId:j.hostSystemId,hostComponentId:j.hostComponentId,role:j.role,ordinal:j.ordinal,profile,orbit});
 }
 function toJson(a){return JSON.parse(JSON.stringify(fromJson(a)));}
 const encode=a=>JSON.stringify(fromJson(a)),decode=json=>fromJson(JSON.parse(json)),profileJson=p=>({...checkedProfile(p)});
 const api={VERSION,SCHEMA,FIXED_PRIMARY_VISUAL,BARYCENTRIC,COMPACT_COMPANION,BH_HOST_STAR,COMPACT_EVENT,AU_KM,SOLAR_RADIUS_KM,RS_KM_PER_SOLAR_MASS,HAWKING_K_PER_INVERSE_SOLAR_MASS,REAL_YEAR_TICKS,MAP_YEAR_TICKS,HILL_SPACING,Kind,Profile,CompanionEnvelope,BlackHoleEnvelope,Orbit,featureKey,unit,kindForRoll,decide,blackHoleCountForRoll,blackHoleStarCount,schwarzschildKm,blackHoleProfile,compactProfile,planCompact,placeCompact,blackHoleMinPericenterAu,planBlackHoleStars,periodTicks,pericenterAu,apocenterAu,at,toJson,fromJson,encode,decode,profileJson};
 if(typeof module!=='undefined')module.exports=api;if(root)root.EUCompactPopulation=api;
})(typeof globalThis!=='undefined'?globalThis:this);
