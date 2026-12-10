/* Shared NEW-catalog policy, ported line-for-line from GenerationPolicy.java. */
(function(){'use strict';
 const MODEL='climate-20261111-v1';
 const pools=globalThis.EUGenerationPools||(typeof module!=='undefined'?require('./generation-pools.js'):null);
 const {ALIEN,COLD_LAND,NORMAL_LAND,WARM_LAND,DRY,COLD_WATER,NORMAL_WATER,WARM_WATER}=pools;
 // Biome-only side hashes: never consume the catalog's main RNG.
 const INHABITED_TYPES=["ordinary","scarlet","frozen_woods","night","golden","sprout_groves"];
 const HABITABLE_WATERS=["minecraft:ocean","minecraft:deep_ocean","minecraft:warm_ocean","minecraft:lukewarm_ocean","minecraft:deep_lukewarm_ocean","minecraft:cold_ocean","minecraft:deep_cold_ocean","minecraft:frozen_ocean","minecraft:deep_frozen_ocean","minecraft:river","minecraft:frozen_river"];
 const ROCKY=["enchanted_universe:regolithbasin","enchanted_universe:light_regolithbasin","enchanted_universe:cratered_regolithbasin","enchanted_universe:stone_regolith","enchanted_universe:brown_regolithbasin","enchanted_universe:beige_regolithbasin","enchanted_universe:pale_beige_regolithbasin","enchanted_universe:ochre_regolithbasin","enchanted_universe:burgundy_regolithbasin","enchanted_universe:yellow_regolithbasin","enchanted_universe:red_regolithbasin","enchanted_universe:sulfur_regolithbasin","enchanted_universe:iced_regolithbasin","enchanted_universe:desert_bare","enchanted_universe:badlands_bare","enchanted_universe:hot_regolithbasin","enchanted_universe:very_hot_regolithbasin","enchanted_universe:oxidized_plains","enchanted_universe:bare_desert","enchanted_universe:bare_badlands","enchanted_universe:bare_eroded_badlands","enchanted_universe:bare_stony_shore","enchanted_universe:bare_windswept_hills","enchanted_universe:bare_beach"];
 const ORDINARY=[...new Set([...NORMAL_LAND,...WARM_LAND,...COLD_LAND,'minecraft:desert','minecraft:badlands','minecraft:eroded_badlands','minecraft:sunflower_plains','minecraft:mushroom_fields','minecraft:beach','minecraft:stony_shore','minecraft:windswept_hills'])].filter(id=>id.startsWith('minecraft:'));
 const ORDINARY_V4=[...ORDINARY,'minecraft:old_growth_birch_forest','minecraft:windswept_gravelly_hills','minecraft:wooded_badlands','minecraft:stony_peaks'];
 const INHABITED_LAND=[ORDINARY,["enchanted_universe:scarlet_forest","enchanted_universe:scarlet_plains"],["enchanted_universe:icy_groves","enchanted_universe:snowy_birch_forest","enchanted_universe:snowy_pine_taiga","enchanted_universe:snowy_spruce_taiga","enchanted_universe:snowy_flower_forest","enchanted_universe:snowy_taiga_hills"],["enchanted_universe:night_forest"],["enchanted_universe:golden_groves"],["enchanted_universe:greensproutsgroves"]];
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 function unit(text){let h=0x811c9dc5;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),0x01000193);return(h>>>0)/4294967296;}
 const u=(seed,salt)=>unit(String(seed)+'|'+MODEL+'|'+salt);
 const normalizedOrbit=(orbit,luminosity)=>orbit/Math.sqrt(Math.max(.01,luminosity));
 function snowFraction(category,orbit,luminosity){const x=normalizedOrbit(orbit,luminosity);return category==='habitable'?.75*clamp((x-.66)/.84,0,1):['cold_habitable','distant'].includes(category)?.75:0;}
 const wet=id=>/ocean|river|lake|estuary|shelf|inland_sea|archipelago_sea|frozen_basin|frozen_archipelago/.test(id);
 const snow=id=>id.includes('snow')||id.includes('frozen')||id.includes('icy')||id.includes('iced')||id.includes('ice_spikes')||id.endsWith(':grove')||id.endsWith('_grove')&&!id.endsWith('cherry_grove')||id.includes('jagged_peaks');
 function living(id){if(/bare_|lifeless_|regolith|icy|iced|oxidized|desert|badlands|peaks|ice_spikes/.test(id))return false;return /forest|grove|sprout|jungle|plains|taiga|meadow|swamp|savanna/.test(id)||wet(id);}
 function barren(id){if(id.startsWith('minecraft:'))return 'enchanted_universe:bare_'+id.slice(10);if(id.startsWith('enchanted_universe:snowy_'))return 'enchanted_universe:bare_'+id.slice(19);return id;}
 function choose(out,pool,count,seed,salt,weight){const candidates=[...new Set(pool)].filter(id=>!out.includes(id));const score=id=>-Math.log(Math.max(1e-10,u(seed,salt+'|'+id)))/Math.max(.001,weight(id));candidates.sort((a,b)=>score(a)-score(b)||(a<b?-1:a>b?1:0));for(const id of candidates){if(count--<=0)break;out.push(id);}}
 const underlying=id=>id.startsWith('enchanted_universe:bare_')?'minecraft:'+id.slice('enchanted_universe:bare_'.length):id;
 function thermalWeight(id,cold){const base=underlying(id);if(WARM_LAND.includes(base)||WARM_WATER.includes(base))return .75-.70*cold;if(base.includes('taiga')||base.includes('cold_ocean'))return .05+.70*cold;return .20;}
 // Avalanche only the new biome salts; unit(), MODEL and all existing streams stay unchanged.
 function biomeUnit(seed,salt){let h=(unit(String(seed)+'|inhabited-biomes-v1|'+salt)*4294967296)|0;h^=h>>>16;h=Math.imul(h,0x7feb352d);h^=h>>>15;h=Math.imul(h,0x846ca68b);h^=h>>>16;return(h>>>0)/4294967296;}
 function rankBiomes(seed,salt,pool){return [...new Set(pool)].sort((a,b)=>biomeUnit(seed,salt+'|'+a)-biomeUnit(seed,salt+'|'+b)||(a<b?-1:a>b?1:0));}
 function inhabitedLand(id){if(INHABITED_LAND.slice(1).some(pool=>pool.includes(id)))return true;return !wet(id)&&!(/bare_|lifeless_|regolith|icy|iced|oxidized|desert|badlands|peaks|ice_spikes/.test(id))&&/forest|grove|sprout|jungle|plains|taiga|meadow|swamp|savanna|mushroom|pale_garden/.test(id);}
 function isInhabited(category,atmosphere,old){return category==='habitable'||(atmosphere!=='none'&&old.some(inhabitedLand));}
 function inhabitedTypeIndex(seed,temperatureC){
  if(!Number.isFinite(temperatureC))return Math.floor(biomeUnit(seed,'type')*INHABITED_TYPES.length);
  const cold=clamp((15-temperatureC)/75,0,1),weights=[1,1,1+2*cold,1+2*cold,1,1];
  let q=biomeUnit(seed,'type')*weights.reduce((a,b)=>a+b,0);
  for(let i=0;i<weights.length;i++){q-=weights[i];if(q<0)return i;}return 5;
 }
 function inhabitedType(seed,temperatureC){return INHABITED_TYPES[inhabitedTypeIndex(seed,temperatureC)];}
 function inhabitedBiomes(seed,atmosphere,temperatureC,v4=false){
  const ordinaryPool=v4?ORDINARY_V4:ORDINARY,landPool=type=>type===0?ordinaryPool:INHABITED_LAND[type];
  const alive=atmosphere!=='none',waterCount=1+Math.floor(biomeUnit(seed,'water-count')*3),count=Math.max(6,2+Math.floor(biomeUnit(seed,'count')*19)),out=[];
  const append=(pool,n)=>{for(const id of pool){if(n<=0)break;if(!out.includes(id)){out.push(id);n--;}}};
  if(!alive)append(rankBiomes(seed,'rocky-variety',ROCKY),Math.max(1,count-waterCount));
  else {
   const type=inhabitedTypeIndex(seed,temperatureC),landSlots=count-waterCount;
   if(type===2){out.push(INHABITED_LAND[2][0]);append(rankBiomes(seed,'frozen-woods',INHABITED_LAND[2].slice(1)),Math.min(landSlots-out.length,1+Math.floor(biomeUnit(seed,'frozen-count')*2)));}
   else if(type!==0)append(INHABITED_LAND[type],Math.min(INHABITED_LAND[type].length,landSlots));
   if(biomeUnit(seed,'mix-presence')<.15&&out.length<landSlots-1){let secondary=Math.floor(biomeUnit(seed,'mix-type')*5);if(secondary>=type)secondary++;append(rankBiomes(seed,'mix-land',landPool(secondary)),Math.min(secondary===1?2:1,landSlots-out.length-1));}
   const ordinaryCount=type===0?Math.max(1,landSlots-out.length):Math.min(landSlots-out.length,1+Math.floor(biomeUnit(seed,'ordinary-mix-count')*2)),ordinary=rankBiomes(seed,'ordinary-land',ordinaryPool);
   if(type===0){const accents=[...out];out.length=0;append(ordinary,ordinaryCount);append(accents,accents.length);}
   else append(ordinary,ordinaryCount);
  }
  append(rankBiomes(seed,'water',HABITABLE_WATERS).map(id=>alive?id:barren(id)),waterCount);
  return out;
 }
 function rockyBiomes(seed,original,expand=false){
  const out=[...new Set(original)],replaceable=id=>ROCKY.includes(id)&&!snow(id)&&!wet(id);
  if(!out.some(replaceable))return out;
  const count=expand?Math.min(20,Math.max(out.length,3+Math.floor(biomeUnit(seed,'rocky-count')*5))):out.length;
  const kept=new Set(out.filter(id=>!replaceable(id))),candidates=rankBiomes(seed,'rocky-variety',ROCKY.filter(id=>!snow(id)&&!kept.has(id)));let index=0;
  const result=out.map(id=>replaceable(id)?candidates[index++]:id);
  while(result.length<count&&index<candidates.length)result.push(candidates[index++]);
  return result;
 }
 function biomes(seed,category,atmosphere,orbit,luminosity,old){
  if(category==='gas_giant')return [];
  // Этот entry point обслуживает только V1/V2; семейства V3 вызываются из classicBiomes.
  if(old.length===1&&old[0]==='enchanted_universe:night_forest')return ['enchanted_universe:night_forest','minecraft:river'];
  const alive=atmosphere!=='none'&&old.some(living),count=2+Math.floor(u(seed,'biome-count')*19),snowCount=Math.floor(count*snowFraction(category,orbit,luminosity)+.5),cold=clamp((normalizedOrbit(orbit,luminosity)-.66)/.84,0,1),wetShare=old.length?old.filter(wet).length/old.length:0;let waterCount=Math.min(count,Math.floor(count*wetShare+.5));if(category==='distant')waterCount=Math.min(waterCount,snowCount);let snowWater=Math.min(waterCount,Math.floor(snowCount*wetShare+.5)),snowLand=snowCount-snowWater;if(category==='distant'){snowWater=waterCount;snowLand=snowCount-snowWater;}
  const result=[],iceLand=[],iceWater=[];
  for(const id of COLD_LAND){iceLand.push(barren(id));if(alive)iceLand.push(id);}
  for(const id of ['minecraft:frozen_ocean','minecraft:deep_frozen_ocean','minecraft:frozen_river']){iceWater.push(barren(id));if(alive)iceWater.push(id);}
  for(const id of ['enchanted_universe:frozen_lake','enchanted_universe:frozen_deep_lake','enchanted_universe:frozen_estuary','enchanted_universe:frozen_basin','enchanted_universe:frozen_shelf','enchanted_universe:frozen_archipelago'])iceWater.push(alive?id:id.replace('enchanted_universe:','enchanted_universe:bare_'));
  choose(result,iceLand,snowLand,seed,'snow-land',id=>alive?(living(id)?1.5:1):1);
  choose(result,iceWater,snowWater,seed,'snow-water',()=>1);
  if(result.length<snowCount)choose(result,iceLand,snowCount-result.length,seed,'snow-fill',()=>1);
  const alien=alive?Math.min(count-result.length,Math.floor(u(seed,'alien-count')*Math.min(4,count))):0;choose(result,ALIEN,alien,seed,'alien',()=>1);
  let waters=[];const land=[];
  for(const list of [NORMAL_WATER,WARM_WATER,COLD_WATER])for(const id of list)if(!snow(id))waters.push(alive?id:barren(id));
  for(const id of ['enchanted_universe:lake','enchanted_universe:deep_lake','enchanted_universe:estuary','enchanted_universe:shelf_sea','enchanted_universe:inland_sea','enchanted_universe:archipelago_sea'])waters.push(alive?id:id.replace('enchanted_universe:','enchanted_universe:bare_'));
  if(category==='distant')waters=[...iceWater];
  choose(result,waters,Math.min(count-result.length,Math.max(0,waterCount-result.filter(wet).length)),seed,'water',id=>thermalWeight(id,cold));
  if(alive){for(const list of [NORMAL_LAND,WARM_LAND])for(const id of list)if(!snow(id))land.push(id);}
  else {land.push(...DRY);for(const id of ['desert','badlands','eroded_badlands','stony_shore','windswept_hills','beach'])land.push(barren('minecraft:'+id));}
  for(const id of old)if(!wet(id)&&!snow(id)&&!id.includes('night_forest')&&!id.includes('savanna'))land.push(!alive?barren(id):id);
  choose(result,land,count-result.length,seed,'land',id=>thermalWeight(id,cold));
  if(result.length<count)choose(result,DRY,count-result.length,seed,'fallback',()=>1);
  return result.slice(0,count);
 }
 function moons(seed,oldCount,gas,orbit,luminosity){if(u(seed,'moon-upgrade')>=.30)return oldCount;const x=normalizedOrbit(orbit,luminosity),r=u(seed,'moon-presence'),n=u(seed,'moon-number');if(x<.66){const t=clamp((x-.20)/.46,0,1);if(r>=.50+.05*t)return 0;return t<.5?(n<.25?2:1):(n<.15?3:n<.4?2:1);}if(x<=1.7){if(gas){if(r<.15)return 0;return 1+Math.min(9,Math.floor(Math.sqrt(n)*10));}if(r<.28)return 0;return 1+Math.min(4,Math.floor(Math.sqrt(n)*5));}if(r<(gas?.08:.18))return 0;return gas?3+Math.min(9,Math.floor(Math.sqrt(n)*10)):1+Math.min(6,Math.floor(Math.sqrt(n)*7));}
 const api={MODEL,unit,normalizedOrbit,snowFraction,wet,snow,living,barren,isInhabited,inhabitedType,inhabitedBiomes,rockyBiomes,biomes,moons};if(typeof window!=='undefined')window.EUGenerationPolicy=api;if(typeof module!=='undefined')module.exports=api;
})();
