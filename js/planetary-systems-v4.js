/* V4: собственные диски звёзд, газовые гиганты и внешний пояс. Зеркало PlanetarySystemV4. */
(function(root){'use strict';
 const H=root.EUHierarchy||(typeof module!=='undefined'?require('./stellar-hierarchy.js'):null);
 const MODEL='ClassicClimateV4',MAX_BODIES=24;
 const u=(seed,salt)=>H.uniform(seed+'|planetary-disks-v4|'+salt),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const presence=s=>['red_dwarf','orange_dwarf','yellow_dwarf'].includes(s)?.92:['white_yellow_dwarf','white_star'].includes(s)?.72:['white_blue_dwarf','blue_dwarf'].includes(s)?.24:['white_dwarf','magnetar'].includes(s)?.16:s==='brown_dwarf'?.30:.46;
 const giantPresence=s=>['red_dwarf','brown_dwarf'].includes(s)?.14:['orange_dwarf','yellow_dwarf'].includes(s)?.38:['white_yellow_dwarf','white_star'].includes(s)?.48:['white_blue_dwarf','blue_dwarf'].includes(s)?.52:['white_dwarf','magnetar'].includes(s)?.30:.40;
 function count(seed,id,star){
  const max=['blue_dwarf','white_blue_dwarf'].includes(star)?5:['white_dwarf','magnetar','brown_dwarf'].includes(star)?6:12,decay=max===5?.50:.92;
  let total=0,weight=1;for(let n=1;n<=max;n++){total+=weight;weight*=decay;}
  let r=u(seed,id+'|count')*total;weight=1;for(let n=1;n<=max;n++){r-=weight;if(r<0)return n;weight*=decay;}return max;
 }
 function gasType(seed,salt,temperature){const q=u(seed,salt+'|gas-type');if(temperature>600)return q<.75?'hot_jupiter':'evaporating';return q<.48?'gas_giant':q<.78?'ice_giant':q<.90?'mini_neptune':q<.96?'gas_dwarf':q<.985?'helium_giant':'puffy';}
 function diskZones(h){return H.zones(h).map(z=>({...z,maxAu:Math.min(z.maxAu,2000*clamp(Math.cbrt(z.hostMass),.3,3))})).filter(z=>z.maxAu>z.minAu*1.5);}
 function pack(h,bodies,slots){
  const kept=bodies.slice(),plan=slots.slice(),zones=diskZones(h);
  while(kept.length){try{return{bodies:kept,slots:plan,orbits:H.stabilize(h,kept,assignments(h,plan),zones)};}catch(error){
   if(!error.message?.startsWith('No mass-stable orbit capacity for '))throw error;
   const host=error.message.slice('No mass-stable orbit capacity for '.length);let remove=-1;
   plan.forEach((slot,i)=>{if(slot.hostId===host)remove=i;});if(remove<0)remove=plan.length-1;kept.splice(remove,1);plan.splice(remove,1);
  }}return{bodies:[],slots:[],orbits:[]};
 }
 function initialTemperature(h,s){return 278.3*Math.pow(Math.max(1e-12,H.meanFlux(h,s.hostId,s.orbitAu,s.eccentricity)),.25)-273.15;}
 function plan(seed,h){
  const out=[];
  for(const zone of diskZones(h)){
   const component=h.components.find(c=>c.id===zone.hostId);if(!component&&zone.hostId!==h.root)continue;
   const star=component?component.star:h.components.reduce((a,b)=>a.luminosity>=b.luminosity?a:b).star,id=zone.hostId,common=!component;
   const chance=presence(star)*(common?(out.length? .45:1):1);if(u(seed,id+'|presence')>=chance||out.length>=MAX_BODIES)continue;
   const lightScale=Math.sqrt(Math.max(.0025,zone.luminosity)),massScale=clamp(Math.cbrt(zone.hostMass),.3,3);
   let inner=Math.max(zone.minAu*1.12,(.18+.22*u(seed,id+'|inner'))*lightScale);
   if(['white_dwarf','magnetar'].includes(star))inner=Math.max(inner,.7+2.3*u(seed,id+'|remnant-inner'));
   if(inner>=zone.maxAu*.75)inner=zone.minAu*1.12;
   const max=zone.maxAu*.90;if(max<=inner*1.5)continue;
   let n=Math.min(count(seed,id,star),Math.max(1,1+Math.floor(Math.log(max/inner)/Math.log(1.65))));n=Math.min(n,MAX_BODIES-out.length);
   const extended=n>=7||u(seed,id+'|architecture')>.34,extent=extended?(35+65*u(seed,id+'|outer'))*massScale:(1.8+4.2*u(seed,id+'|outer'))*lightScale;
   let outer=Math.min(max,Math.max(inner*Math.pow(1.65,n-1),extent));
   if(n===1)outer=inner=Math.min(outer,Math.max(inner,Math.exp(Math.log(inner)+u(seed,id+'|single-radius')*Math.log(Math.max(1,outer/inner)))));
   const axes=[];for(let i=0;i<n;i++){const f=n<=1?0:(i+.16*(u(seed,id+'|axis|'+i)-.5))/(n-1);axes.push(inner*Math.pow(outer/inner,clamp(f,0,1)));}
   const gasDisk=u(seed,id+'|giants')<giantPresence(star),gasCount=gasDisk?Math.min(Math.max(1,n-1),n>=7?2+Math.floor(u(seed,id+'|giant-count')*3):1+Math.floor(u(seed,id+'|giant-count')*2)):0;
   const order=axes.map((_,i)=>i),rank=i=>u(seed,id+'|gas-rank|'+i)+(axes[i]<1.7*lightScale?2:0);order.sort((a,b)=>rank(a)-rank(b)||a-b);
   const gasSlots=new Set(order.slice(0,gasCount));
   for(let i=0;i<n;i++){
    const salt=id+'|body|'+i,gas=gasSlots.has(i),far=i/Math.max(1,n-1),q=u(seed,salt+'|e');let e=.004+.065*q;
    if(far>.65&&u(seed,salt+'|scattered')<.22)e=.10+.26*q;
    let inclination=.2+3*u(seed,salt+'|plane');if(e>.10)inclination+=8*u(seed,salt+'|tilt');
    const slot={hostId:id,orbitAu:axes[i],eccentricity:e,inclinationDeg:inclination,gas,dwarf:false,gasArchetype:null};
    if(gas)slot.gasArchetype=gasType(seed,salt,initialTemperature(h,slot));out.push(slot);
   }
   const dwarfs=extended&&u(seed,id+'|dwarfs')<.65?1+Math.floor(u(seed,id+'|dwarf-count')*3):0;let previous=outer;
   for(let i=0;i<dwarfs&&out.length<MAX_BODIES;i++){
    const salt=id+'|dwarf|'+i,e=.12+.46*u(seed,salt+'|e'),axis=previous*(1.8+1.8*u(seed,salt+'|gap'));if(axis*(1+e)>max)break;
    out.push({hostId:id,orbitAu:axis,eccentricity:e,inclinationDeg:5+31*u(seed,salt+'|tilt'),gas:false,dwarf:true,gasArchetype:null});previous=axis;
   }
  }
  return out;
 }
 function assignments(h,slots){return slots.map(s=>({hostId:s.hostId,orbitAu:s.orbitAu,eccentricity:s.eccentricity,equivalentLuminosity:H.luminosity(h,s.hostId),hostMass:H.mass(h,s.hostId)}));}
 function elements(seed,a,slot){return{...H.orbitData(seed,a.orbitAu,a.eccentricity),inclinationDeg:slot.inclinationDeg,ascendingNodeDeg:u(seed,'node')*360,argumentPeriapsisDeg:u(seed,'argument')*360};}
 const api={MODEL,MAX_BODIES,plan,assignments,initialTemperature,elements,diskZones,pack};root.EUPlanetaryV4=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
