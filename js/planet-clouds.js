/* Profile and field formulas ported from PlanetCloudMath.java; continuous map coordinates. */
(function(){'use strict';
 const EUPlanetClimate=globalThis.EUPlanetClimate||(typeof module!=='undefined'?require('./planet-climate.js'):null);
 const EUSurfaceFacts=globalThis.EUSurfaceFacts||(typeof module!=='undefined'?require('./surface-facts.js'):null);
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),fract=v=>v-Math.floor(v),smooth=(a,b,v)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v);};
 const colors=['#f5f7ff','#dbedff','#ebcc87','#b8d4e3','#e8e0bd','#d6e0eb','#b39478'];
 function geometrySeed(seed){let value=BigInt.asUintN(64,BigInt(seed)^0x434c4f55444cn);value=BigInt.asUintN(64,(value^(value>>30n))*0xbf58476d1ce4e5b9n);value=BigInt.asUintN(64,(value^(value>>27n))*0x94d049bb133111ebn);return Number((value^(value>>31n))&65535n);}
 function profile(p,familyOverride=-1){
  const normalizeKey=v=>String(v??'').replace(/^[\x00-\x20]+|[\x00-\x20]+$/g,'').toLowerCase();
  const density=p.atmosphereDensity??EUPlanetClimate.density(p.atmosphere);
  const a=normalizeKey(p.archetype),cat=normalizeKey(p.category||p.type||''),d=Number.isFinite(density)?clamp(density,0,1):0,t=Number.isFinite(p.temperatureC)?p.temperatureC:15,gas=EUPlanetClimate.fractions(p.composition),gh=EUPlanetClimate.estimate(d,p.composition,t).index;
  const water=gas.H2O||0,methane=gas.CH4||0,ammonia=gas.NH3||0,co2=gas.CO2||0,sulfur=(gas.SO2||0)+(gas.H2S||0),wet=['ocean','hycean','panthalassic','tidal_eyeball','snowball'].includes(a),giant=cat==='gas_giant'||a.includes('giant')||['mini_neptune','puffy','super_puff','gas_dwarf'].includes(a),tidal=a==='tidal_eyeball';
  const top=t-(giant?25+90*d:8+25*d)*(1-.35*gh);let condensate=-1;
  if(t>700&&((gas.FE||0)>.001||(gas.SIH4||0)>.001||(gas.SIO2||0)>.001))condensate=6;
  else if(sulfur>.00001&&t>70&&t<700)condensate=2;
  else if(methane>.003&&top<-110&&t<-75)condensate=3;
  else if((ammonia>.001||a==='ammonia')&&top<-30&&t<30)condensate=4;
  else if(co2>.1&&top<-115&&t<-70)condensate=5;
  else if((water>.000001||wet)&&t<140&&t>-150)condensate=top<-12?1:0;
  else if(giant&&sulfur>.0001&&t<80)condensate=2;
  let family=0;if(d>.04&&condensate>=0&&a!=='airless'){
   if(tidal)family=6;else if(d<.4||condensate===6||(t>80&&condensate!==2))family=2;
   else if(t<-35&&!giant)family=6;else if(condensate===2||(d>=.75&&gh>.8&&t<30))family=5;
   else if(wet&&t>=24&&t<85&&d>=.7)family=4;else if(giant||t<=5||d>=.7)family=3;else family=1;
  }
  const eligible=d>.04&&condensate>=0&&a!=='airless';
  if(Number.isInteger(familyOverride)&&familyOverride>=0&&familyOverride<=6)family=familyOverride===0?0:eligible?familyOverride:0;
  if(condensate<0)condensate=0;let humidity=Math.max(wet?.75:(p.clouds||EUSurfaceFacts?.life(p))?.25:0,Math.min(1,Math.sqrt(water/.025)));if(condensate!==0&&condensate!==1)humidity=.55;
  let coverage=family===0?0:Math.min(.72,.10+.36*d+.12*humidity+.08*gh+(family===5?.08:0));if(family===2)coverage*=.55;if(family===6&&!tidal)coverage*=.75;
  const stepSeconds=Math.round(clamp(10-4*d-2*gh+(t<-70?1:0),3,10)),morphSeconds=30+15*Math.round(clamp(5-2*d-gh+(family===2?1:0),0,6)),height=clamp(.018+.035*d+.020*gh+(condensate===2||condensate===6?.035:0),.018,.126);
  let seed;try{seed=geometrySeed(p.seed);}catch(_){seed=geometrySeed(BigInt(EUOrbits.fnv1a32(String(p.seed))));}
  return {family,condensate,coverage,geometrySeed:seed,stepSeconds,morphSeconds,cloudHeightFraction:height,greenhouseIndex:gh,tidalEyeball:tidal};
 }
 // Standalone planet preview only. Never read choices from a saved catalog or change its RNG.
 const familyIds=Object.freeze({none:0,cumulus:1,wisps:2,fronts:3,cyclone:4,overcast:5,eyeball:6});
 const previewSchema='eu.planet-preview.v1',previewStorageKey='eu_planet_preview_v1';
 function previewConfig(value={}){
  if(!value||typeof value!=='object'||Array.isArray(value)||(value.schema!=null&&value.schema!==previewSchema))throw Error('Invalid planet preview configuration');
  const fields=['schema','seed','tempC','size','pixel','kind','tilt','atm','field','magtilt','composition','habitable','clouds','cloudType'];
  if(Object.keys(value).some(key=>!fields.includes(key)))throw Error('Unknown preview configuration field');
  const choice=(key,values,fallback)=>{const v=value[key]??fallback;if(!values.includes(v))throw Error('Invalid preview '+key);return v;};
  const number=(key,fallback,min,max)=>{const v=Number(value[key]??fallback);if(!Number.isFinite(v))throw Error('Invalid preview '+key);return clamp(v,min,max);};
  const seed=Number(value.seed??7);
  if(!Number.isSafeInteger(seed))throw Error('Invalid preview seed');
  const composition=String(value.composition??'N2,O2,AR,H2O');if(composition.length>2048)throw Error('Invalid preview composition');
  return {schema:previewSchema,seed,tempC:number('tempC',-60,-220,2600),size:choice('size',[36,64,128,256,512],256),
   pixel:choice('pixel',['auto','1','2','4'],'auto'),kind:choice('kind',['rocky','gas'],'gas'),tilt:number('tilt',0,0,60),
   atm:choice('atm',Object.keys(EUPlanetClimate.DENSITY),'moderate'),field:number('field',.5,0,5),magtilt:number('magtilt',0,-30,30),
   composition,habitable:value.habitable===true,clouds:number('clouds',.36,0,1),cloudType:choice('cloudType',['auto',...Object.keys(familyIds)],'auto')};
 }
 function previewProfile(value){
  const c=previewConfig(value),body={seed:String(c.seed),category:c.kind==='gas'?'gas_giant':'terrestrial',
   archetype:c.kind==='gas'?'gas_giant':'rocky_thin',atmosphere:c.atm,temperatureC:c.tempC,
   composition:c.composition,clouds:c.clouds>0,life:false};
  const automatic=profile(body),eligible=automatic.family>0;
  const physical=profile(body,c.cloudType==='auto'?-1:familyIds[c.cloudType]);
  const coverage=Math.min(c.clouds,physical.coverage),family=Object.keys(familyIds).find(key=>familyIds[key]===physical.family);
  return {profile:{...physical,coverage},eligible,requestedFamily:c.cloudType,family,color:colors[physical.condensate],
   reason:c.cloudType==='none'?'disabled':!eligible?(EUPlanetClimate.density(c.atm)<=.04?'no-atmosphere':'no-condensate'):coverage===0?'zero-coverage':'visible',
   allowedFamilies:eligible?['auto',...Object.keys(familyIds)]:['auto','none']};
 }
 function previewResolution(discPx,pixel='auto'){
  if(![36,64,128,256,512].includes(discPx)||!['auto','1','2','4'].includes(String(pixel)))throw Error('Invalid preview resolution');
  const step=pixel==='auto'?1:Number(pixel),side=Math.round(discPx*1.18);
  return {discPx,side,pixel:step,textureSize:Math.ceil(discPx/step),rasterSize:Math.ceil(side/step)};
 }
 function hash(x,y,seed){return fract(Math.sin(x*127.1+y*311.7+seed*.173)*43758.5453);}
 function noise(x,y,seed){const ix=Math.floor(x),iy=Math.floor(y);let fx=fract(x),fy=fract(y);fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);const a=hash(ix,iy,seed),b=hash(ix+1,iy,seed),c=hash(ix,iy+1,seed),d=hash(ix+1,iy+1,seed);return(a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy;}
 function field(family,x,y,freq,warp,seed,epoch){const px=x*freq+warp*1.5,py=y*freq-warp,n=noise(px,py,seed+epoch*17);
  if(family===2)return .72*noise(x*2+warp,y*22,seed+epoch*17)+.28*n;
  if(family===3)return .62*(1-Math.abs(Math.sin((y*6+x*.8+warp*.8)*Math.PI)))+.38*n;
  if(family===4){const cx=.30+.40*hash(3,7,seed),cy=.30+.40*hash(8,2,seed),dx=x-cx,dy=y-cy,r=Math.hypot(dx,dy),arms=.5+.5*Math.cos(Math.atan2(dy,dx)*3-r*29+warp*2);return(.64*arms+.36*n)*smooth(.025,.07,r)*(1-.3*smooth(.18,.55,r));}
  if(family===5)return .30+.70*n;return .70*n+.30*noise(px*2,py*2,seed+71+epoch*17);
 }
 function hash3(x,y,z,seed){return fract(Math.sin(x*127.1+y*311.7+z*74.7+seed*.173)*43758.5453);}
 function noise3(x,y,z,seed){const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);let fx=fract(x),fy=fract(y),fz=fract(z);fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);fz=fz*fz*(3-2*fz);const h=(dx,dy,dz)=>hash3(ix+dx,iy+dy,iz+dz,seed),x00=h(0,0,0)+(h(1,0,0)-h(0,0,0))*fx,x10=h(0,1,0)+(h(1,1,0)-h(0,1,0))*fx,x01=h(0,0,1)+(h(1,0,1)-h(0,0,1))*fx,x11=h(0,1,1)+(h(1,1,1)-h(0,1,1))*fx,a=x00+(x10-x00)*fy,b=x01+(x11-x01)*fy;return a+(b-a)*fz;}
 function sphereField(p,nx,ny,nz,epoch){const h=Math.round(p.cloudHeightFraction/.018)*.018,f=7-12*h,warp=noise3(nx*2.1+9,ny*2.1+2,nz*2.1+5,p.geometrySeed+epoch*17)-.5,x=nx*f+warp*1.15,y=ny*f-warp*.75,z=nz*f+warp*.55,n=noise3(x,y,z,p.geometrySeed+epoch*17);if(p.family===2)return .72*noise3(nx*2+warp,ny*22,nz*2,p.geometrySeed+epoch*17)+.28*n;if(p.family===3)return .62*(1-Math.abs(Math.sin((ny*6+nx*.8+nz*.45+warp*.8)*Math.PI)))+.38*n;if(p.family===4){const cx=.3+.4*hash(3,7,p.geometrySeed),cy=.3+.4*hash(8,2,p.geometrySeed),dx=nx*.5+.5-cx,dy=ny*.5+.5-cy,r=Math.hypot(dx,dy),arms=.5+.5*Math.cos(Math.atan2(dy,dx)*3-r*29+warp*2);return(.64*arms+.36*n)*smooth(.025,.07,r)*(1-.3*smooth(.18,.55,r));}if(p.family===5)return .3+.7*n;return .7*n+.3*noise3(x*2,y*2,z*2,p.geometrySeed+71+epoch*17);}


 function sample(p,u,v,seconds,lx=1,ly=0){if(!p.family||!p.coverage)return 0;const time=Math.max(0,seconds),morph=Math.floor(time/p.morphSeconds),phase=smooth(0,1,(time-morph*p.morphSeconds)/p.morphSeconds),drift=time/(p.stepSeconds*256),x=fract(u-drift),y=fract(v-drift*.23),height=Math.round(p.cloudHeightFraction/.018)*.018,freq=7-12*height,warp=noise((2*x-1)*3+9,(2*y-1)*3+2,p.geometrySeed)-.5;
  let nx=u*2-1,ny=v*2-1,nz=Math.sqrt(Math.max(0,1-nx*nx-ny*ny));const spin=drift*Math.PI*2,cs=Math.cos(spin),sn=Math.sin(spin),rx=nx*cs+nz*sn,rz=nz*cs-nx*sn;nx=rx;nz=rz;const a=sphereField(p,nx,ny,nz,morph),b=sphereField(p,nx,ny,nz,morph+1);let mask=1;
  if(p.family===6){if(p.tidalEyeball){const dx=u*2-1,dy=v*2-1,z=Math.sqrt(Math.max(0,1-dx*dx-dy*dy)),mu=(dx*lx+dy*ly+z*.22)/Math.sqrt(1.0484);const cap=smooth(.25,.78,mu+.14*warp),rim=(1-smooth(.08,.40,Math.abs(mu-.1+.18*warp)))*.75;mask=Math.min(1,Math.max(cap,rim)*(.08+.92*smooth(-.18,.12,mu)));}else mask=.18+.82*smooth(.25,.88,Math.abs(v*2-1));}
  return smooth(.60-.28*p.coverage,.78-.28*p.coverage,a+(b-a)*phase)*p.coverage*mask*.58;
 }
 const snapshots=new WeakMap();let redraws=0;
 function snapshot(body,seconds,lx=1,ly=0){let item=snapshots.get(body);if(!item){item={profile:profile(body),frame:-1,angle:-1,canvas:null};snapshots.set(body,item);}if(!item.profile.family)return item;
  const frame=Math.floor(seconds),angle=item.profile.tidalEyeball?Math.round(Math.atan2(ly,lx)*16/Math.PI):0;if(item.frame===frame)return item;
  item.frame=frame;item.angle=angle;const side=160,cv=item.canvas||document.createElement('canvas');if(!item.canvas){cv.width=cv.height=side;}const c=cv.getContext('2d'),img=c.createImageData(side,side),color=colors[item.profile.condensate],rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){const nx=(x+.5)/side*2-1,ny=(y+.5)/side*2-1,q=nx*nx+ny*ny;if(q>=1)continue;const daylight=.12+.88*smooth(-.18,.25,nx*lx+ny*ly+Math.sqrt(1-q)*.22),a=sample(item.profile,(nx+1)*.5,(ny+1)*.5,frame,lx,ly)*smooth(1,.94,Math.sqrt(q)),i=(y*side+x)*4;img.data[i]=rgb[0]*daylight;img.data[i+1]=rgb[1]*daylight;img.data[i+2]=rgb[2]*daylight;img.data[i+3]=Math.min(95,Math.round(a*255));}
  c.putImageData(img,0,0);item.canvas=cv;redraws++;return item;
 }
 function draw(ctx,x,y,r,body,seconds,lx=1,ly=0){if(r<10||!EUPlanetMaterials.transition(r,innerWidth,innerHeight)||x+r<0||y+r<0||x-r>innerWidth||y-r>innerHeight)return;const item=snapshot(body,seconds,lx,ly);if(!item.canvas)return;ctx.save();ctx.globalAlpha*=EUPlanetMaterials.transition(r,innerWidth,innerHeight);ctx.imageSmoothingEnabled=true;ctx.drawImage(item.canvas,x-r,y-r,r*2,r*2);ctx.restore();}
 const api={profile,geometrySeed,sample,snapshot,draw,colors,familyIds,previewConfig,previewProfile,previewResolution,previewSchema,previewStorageKey,get redraws(){return redraws}};if(typeof window!=='undefined')window.EUClouds=api;if(typeof module!=='undefined')module.exports=api;
})();
