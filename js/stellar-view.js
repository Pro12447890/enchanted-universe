/* Данные звёзд и выбор объектов: один контракт для A–E, карточек и карты. */
(function(root){'use strict';
 const H=root.EUHierarchy||(typeof module!=='undefined'?require('./stellar-hierarchy.js'):null);
 function components(system){
  if(system?.stellarHierarchy?.components?.length)return system.stellarHierarchy.components;
  if(!system)return[];
  const out=[H.legacyComponent('A',system.name,system.star)];
  if(system.companion)out.push({...H.legacyComponent('B',system.companion.name,system.companion.star),orbitAu:system.companion.orbitAu});
  return out;
 }
 function component(system,id='A'){return components(system).find(c=>c.id===id)||null;}
 function hostComponents(system,planet){
  const cs=components(system),h=system?.stellarHierarchy;
  let host=planet?.orbitHost||'primary';
  if(host==='primary')host='A';else if(host==='secondary')host='B';
  if(host==='barycenter')return cs;
  const visit=id=>{const c=cs.find(c=>c.id===id);if(c)return[c];const n=h?.orbits?.find(n=>n.id===id);return n?[...visit(n.left),...visit(n.right)]:[];};
  const found=visit(host);return found.length?found:cs.slice(0,1);
 }
 function spectral(c){
  if(!c)return'—';const key=c.star,t=c.temperatureK||H.profile(key).temperatureK;
  if(key==='white_dwarf')return'D';
  if(key==='magnetar'||key==='neutron_star'||key==='pulsar')return'NS';
  if(key==='brown_dwarf')return t<550?'Y':t<1300?'T':'L';
  const bands=[['O',30000,53000],['B',10000,30000],['A',7400,10000],['F',6000,7400],['G',5300,6000],['K',3900,5300],['M',2300,3900]],b=bands.find(b=>t>=b[1])||bands.at(-1);
  const subclass=Math.max(0,Math.min(9,Math.floor(10*(b[2]-t)/(b[2]-b[1]))));
  return(key==='carbon_star'?'C':b[0]+subclass)+(key.endsWith('supergiant')?' I':key.endsWith('giant')||key==='carbon_star'?' III':' V');
 }
 // Попадание в видимый диск приоритетнее зоны удобства и орбитальной линии.
 // При наложении дисков выбирается ближайший центр относительно их радиусов.
 function pick(candidates,x,y,touch){let best=null,score=Infinity;for(const c of candidates){
  const r=Math.max(.1,c.r),d=Math.hypot(x-c.x,y-c.y),pad=touch?14:7;
  if(d>r+pad)continue;
  const s=d<=r?.5*d/r:1+(d-r)/pad;
  if(s<score){score=s;best=c.ref;}
 }return best;}
 const api={components,component,hostComponents,spectral,pick};root.EUStellarView=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
