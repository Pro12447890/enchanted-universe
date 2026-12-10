/* Irregular settlement density, rendered only as separate city-light grains. */
(function(){'use strict';
 const cached=new WeakMap();const fract=x=>x-Math.floor(x);
 function hash(x,y,seed){return fract(Math.sin(x*127.1+y*311.7+seed*.173)*43758.5453);}
 function level(p){if(/^(земля|earth)$/i.test(p.name||''))return 1;if(!['habitable','cold_habitable'].includes(p.category||p.type))return 0;return orbital(p)===2?2:1;}
 function orbital(p){if(/^(земля|earth)$/i.test(p.name||''))return 1;if(p.category!=='habitable')return 0;let seed;try{seed=BigInt(p.seed);}catch(_){seed=0n;}let h=BigInt.asIntN(64,seed*0x9e3779b97f4a7c15n^BigInt(javaHash(p.id||'')));h=BigInt.asIntN(64,h^BigInt.asUintN(64,h)>>33n);h=BigInt.asIntN(64,h*0xff51afd7ed558ccdn);h=BigInt.asIntN(64,h^BigInt.asUintN(64,h)>>33n);const mod=(v,n)=>Number((v%n+n)%n);if(mod(h,10000n)>=120)return 0;return mod(h/10000n,1000n)<225?2:1;}
 function javaHash(s){let h=0;for(let i=0;i<s.length;i++)h=(Math.imul(h,31)+s.charCodeAt(i))|0;return h;}
 // This field controls only grain placement; it is never composited as visible light.
 function addDensity(field,side,x,y,rx,ry,weight){
  for(let yy=Math.max(0,Math.floor(y-2*ry));yy<=Math.min(side-1,Math.ceil(y+2*ry));yy++)for(let xx=Math.max(0,Math.floor(x-2*rx));xx<=Math.min(side-1,Math.ceil(x+2*rx));xx++){
   const q=((xx+.5-x)/rx)**2+((yy+.5-y)/ry)**2,i=yy*side+xx;field[i]=Math.max(field[i],weight*Math.exp(-q*2));
  }
 }
 function build(p,m){const type=level(p);if(!type)return null;const material=EUPlanetMaterials.materialMask(p,m);if(!material)return null;const side=material.side,seed=EUOrbits.fnv1a32(String(p.seed)+'|cities'),settle=material.settleable,eligible=[];for(let i=0;i<settle.length;i++)if(settle[i])eligible.push(i);if(!eligible.length)return null;
  const cv=document.createElement('canvas');cv.width=cv.height=side;const ctx=cv.getContext('2d'),nodes=[],density=new Float32Array(side*side);
  const districts=type===2?16:11;
  for(let n=0;n<districts;n++){let chosen=-1,best=-1;for(let k=0;k<180;k++){const at=eligible[Math.floor(hash(k,n,seed)*eligible.length)],x=at%side,y=Math.floor(at/side),near=nodes.length?Math.min(...nodes.map(v=>Math.hypot(x-v.x,y-v.y))):side;if(near<side*.035)continue;const terrain=.30+.70*hash(x*.035,y*.035,n+seed*.001),chance=.35+.65*hash(k,n+5,seed),spacing=near<side*.075?.55+.45*near/(side*.075):1,score=terrain*chance*spacing;if(score>best){best=score;chosen=at;}}
   if(chosen<0)continue;const center={x:chosen%side+.5,y:Math.floor(chosen/side)+.5};nodes.push(center);const hubs=[center],rx=side*(.018+.052*hash(n,7,seed)),ry=rx*(.45+.5*hash(n,9,seed));
   addDensity(density,side,center.x,center.y,rx,ry,.95);
   for(let j=1;j<90;j++){
    // Rejected land candidates do not enter hubs: sample its actual current length.
    const parent=Math.floor(Math.pow(hash(j,n+17,seed),1.7)*hubs.length),origin=hubs[parent],radius=.18+1.05*Math.sqrt(hash(j,n+19,seed)),angle=hash(j,n+23,seed)*Math.PI*2,point={x:origin.x+Math.cos(angle)*rx*radius,y:origin.y+Math.sin(angle)*ry*radius};
    const xx=Math.floor(point.x),yy=Math.floor(point.y);if(xx<0||yy<0||xx>=side||yy>=side||!settle[yy*side+xx])continue;hubs.push(point);
    addDensity(density,side,point.x,point.y,rx*(.12+.28*hash(j,n+29,seed)),ry*(.16+.34*hash(j,n+31,seed)),.35+.5*hash(j,n+37,seed));
   }
  }
  // Only separated, independently sized grains are painted. Clear pixels separate glyph bounds.
  const blocked=new Uint8Array(side*side);let grains=0;
  for(let k=0;k<eligible.length*2;k++){
   const at=eligible[Math.floor(hash(k,101,seed)*eligible.length)];if(hash(k,103,seed)>.0015+density[at]*.48)continue;
   const x=at%side+.12+.76*hash(k,107,seed),y=Math.floor(at/side)+.12+.76*hash(k,109,seed),r=.22+.48*hash(k,113,seed)**2;
   const x0=Math.max(0,Math.floor(x-r)),x1=Math.min(side-1,Math.floor(x+r)),y0=Math.max(0,Math.floor(y-r)),y1=Math.min(side-1,Math.floor(y+r));let free=true;
   for(let yy=y0;yy<=y1&&free;yy++)for(let xx=x0;xx<=x1;xx++)if(blocked[yy*side+xx]){free=false;break;}if(!free)continue;
   for(let yy=Math.max(0,y0-1);yy<=Math.min(side-1,y1+1);yy++)for(let xx=Math.max(0,x0-1);xx<=Math.min(side-1,x1+1);xx++)blocked[yy*side+xx]=1;
   ctx.globalAlpha=.58+.42*hash(k,127,seed);ctx.fillStyle=type===2?'rgb(169,224,255)':'rgb(255,218,159)';ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();grains++;
  }ctx.globalAlpha=1;
  // Final clip uses the identical water/snow/biome mask as the rendered surface.
  const pixels=ctx.getImageData(0,0,side,side);let lights=0,waterLights=0;for(let i=0;i<settle.length;i++){if(!settle[i])pixels.data[i*4+3]=0;if(pixels.data[i*4+3]){lights++;if(material.liquid[i])waterLights++;}}ctx.putImageData(pixels,0,0);
  return {canvas:cv,lights,waterLights,districts:nodes.length,grains,side};
 }
 function draw(ctx,x,y,r,p,m,lx,ly,seconds){if(r<14||!level(p)||!EUPlanetMaterials.transition(r,innerWidth,innerHeight)||x+r<0||y+r<0||x-r>innerWidth||y-r>innerHeight)return;let item=cached.get(p);if(!cached.has(p)){if(!EUPlanetMaterials.materialMask(p))return;item=build(p,m);cached.set(p,item);}if(!item)return;
  ctx.save();ctx.globalAlpha*=EUPlanetMaterials.transition(r,innerWidth,innerHeight);// Shading uses a reusable canvas, never allocates one per frame.
  let shaded=item.shaded;if(!shaded){shaded=document.createElement('canvas');shaded.width=shaded.height=item.side;item.shaded=shaded;}
  const sector=Math.round(Math.atan2(ly,lx)*48/Math.PI),frame=Math.floor(seconds);const c=shaded.getContext('2d');if(item.sector!==sector||item.frame!==frame){item.sector=sector;item.frame=frame;c.clearRect(0,0,item.side,item.side);c.drawImage(item.canvas,0,0);c.globalCompositeOperation='destination-in';const g=c.createLinearGradient(item.side*(.5+lx*.5),item.side*(.5+ly*.5),item.side*(.5-lx*.5),item.side*(.5-ly*.5));g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(.40,'rgba(0,0,0,0)');g.addColorStop(.62,'rgba(0,0,0,.5)');g.addColorStop(1,'rgba(0,0,0,1)');c.fillStyle=g;c.fillRect(0,0,item.side,item.side);c.globalCompositeOperation='destination-out';const clouds=EUClouds.snapshot(p,seconds,lx,ly);if(clouds.canvas){c.globalAlpha=.86;c.drawImage(clouds.canvas,0,0,item.side,item.side);c.globalAlpha=1;}c.globalCompositeOperation='source-over';}ctx.globalCompositeOperation='screen';ctx.drawImage(shaded,x-r,y-r,2*r,2*r);ctx.restore();
 }
 function orbitalRing(p){if(p?.mystery)return true;if(!p||/^(земля|earth)$/i.test(p.name||'')||orbital(p)===0)return false;let seed;try{seed=BigInt(p.seed);}catch(_){seed=0n;}const h=BigInt.asIntN(64,seed*0xc2b2ae3d27d4eb4fn^BigInt(javaHash(p.id||'')));return Number((h%100n+100n)%100n)<15;}
 function groundColor(p){const n=p?level(p):0;return n===2?'cool':n===1?'warm':'none';}
 function ringColor(p){return !orbitalRing(p)?'none':p.mystery||level(p)===2?'cool':'warm';}
 const api={level,orbital,orbitalRing,groundColor,ringColor,build,draw,get:p=>cached.get(p)};if(typeof window!=='undefined')window.EUCities=api;if(typeof module!=='undefined')module.exports=api;
})();
