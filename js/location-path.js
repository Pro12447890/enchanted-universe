/* Общий путь EU: signed64, UTF-8 percent-encoding, строгая глубина и чтение каталога. */
(function(root){'use strict';
 const MIN=-(1n<<63n),MAX=(1n<<63n)-1n,LIMIT=8192,MAX_MOON=2147483647;
 function seed(value){
  if(typeof value==='number'&&!Number.isSafeInteger(value))return null;
  if(!['string','bigint','number'].includes(typeof value))return null;
  const s=String(value);if(!/^-?[0-9]+$/.test(s)||s.length>21)return null;
  try{const n=BigInt(s);return n<MIN||n>MAX?null:n.toString();}catch(_){return null;}
 }
 function segment(value){
  if(typeof value!=='string'||!value.length||value.length>1024||/[\u0000-\u001f\u007f]/.test(value)||!value.trim().length)return false;
  try{encodeURIComponent(value);return true;}catch(_){return false;}
 }
 function encodeSegment(value){return encodeURIComponent(value).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());}
 function valid(p){return !!p&&seed(p.seed)!==null&&(!p.galaxy||p.galaxy==='MilkyWay')&&segment(p.system)
  &&(p.componentId==null||segment(p.componentId))&&(p.designation==null||segment(p.designation))
  &&(p.designation==null||p.componentId!=null)&&(p.moonIndex==null||p.designation!=null&&Number.isInteger(p.moonIndex)&&p.moonIndex>0&&p.moonIndex<=MAX_MOON);}
 function formatPath(p){
  if(!valid(p))return '';
  try{let out='['+seed(p.seed)+'/MilkyWay/'+encodeSegment(p.system);
   if(p.componentId!=null)out+='/star:'+encodeSegment(p.componentId);
   if(p.designation!=null)out+='/planet:'+encodeSegment(p.designation);
   if(p.moonIndex!=null)out+='/moon:'+p.moonIndex;
   out+=']';return out.length<=LIMIT?out:'';
  }catch(_){return '';}
 }
 function parsePath(input){
  if(typeof input!=='string'||input.length>LIMIT)return null;
  const match=/^\[(-?[0-9]+)\/MilkyWay\/([^/\[\]]+)(?:\/star:([^/\[\]]+))?(?:\/planet:([^/\[\]]+))?(?:\/moon:([1-9][0-9]*))?\]$/.exec(input.trim());
  if(!match)return null;
  try{const p={seed:seed(match[1]),galaxy:'MilkyWay',system:decodeURIComponent(match[2]),componentId:match[3]==null?null:decodeURIComponent(match[3]),designation:match[4]==null?null:decodeURIComponent(match[4]),moonIndex:match[5]==null?null:Number(match[5])};return valid(p)&&formatPath(p)?p:null;}catch(_){return null;}
 }
 const role=e=>e&&(e.role||e.kind);
 const compact=e=>['compact_host','compact_planet','compact_moon'].includes(role(e));
 const compactView=()=>root.EUCompactHostView||(typeof module!=='undefined'?require('./compact-host-view.js'):null);
 const systemName=s=>s&&(s.formalName||s.formal||s.name)||'';
 function host(system,planet){const id=planet?.orbitHost||'primary';return id==='primary'?'A':id==='secondary'?'B':id==='barycenter'?(system.stellarHierarchy?.root||'AB'):id;}
 function fromEntry(entry,catalog){
  if(!entry||!catalog)return '';
   if(compact(entry)){const p=compactView()?.location(entry,catalog);return p?formatPath(p):'';}
  const p={seed:catalog.worldSeed??catalog.seed,system:entry.hole?'hole:'+entry.hole.id:systemName(entry.system)},r=role(entry);
  if(entry.hole)return formatPath(p);
  if(r==='attachment'){
    if(!entry.attachment||(!entry.system&&!entry.hostHole))return '';
    if(entry.hostHole)p.system='hole:'+entry.hostHole.id;
    p.componentId=entry.attachment.id;return formatPath(p);
   }
   if(!entry.system)return '';
  if(r!=='system')p.componentId=entry.planet?host(entry.system,entry.planet):entry.componentId||(r==='companion'?'B':'A');
  if(entry.planet)p.designation=entry.planet.designation||entry.planet.name;
  if(r==='moon'){if(!entry.moon||!Number.isInteger(entry.moon.index))return '';p.moonIndex=entry.moon.index+1;}
  return formatPath(p);
 }
 function resolve(parts,catalog,db){
  if(!valid(parts)||!catalog||!db||seed(catalog.worldSeed??catalog.seed)!==seed(parts.seed))return null;
  const unique=xs=>xs.length===1?xs[0]:null;
   if(parts.system.startsWith('compact:')){
    if(parts.componentId==null||!Object.hasOwn(catalog,'compactHostPlanets'))return null;
    const canonical=formatPath(parts);return unique(db.entries.filter(e=>compact(e)&&fromEntry(e,catalog)===canonical));
   }
  if(parts.system.startsWith('hole:')){
    const hole=unique(db.entries.filter(e=>e.hole&&'hole:'+e.hole.id===parts.system));
    if(!hole||parts.componentId==null)return hole;
    return parts.designation==null?unique(db.entries.filter(e=>e.hostHole?.id===hole.hole.id&&e.attachment?.id===parts.componentId)):null;
   }
  const system=unique(catalog.systems.filter(s=>systemName(s)===parts.system));if(!system)return null;
  const entries=db.entries.filter(e=>e.system===system);
  if(parts.componentId==null)return unique(entries.filter(e=>role(e)==='system'));
  if(parts.designation==null)return unique(entries.filter(e=>role(e)==='attachment'?e.attachment.id===parts.componentId:['star','companion'].includes(role(e))&&(e.componentId||(role(e)==='star'?'A':'B'))===parts.componentId));
  const planets=system.planets.filter(p=>(p.designation||p.name)===parts.designation&&host(system,p)===parts.componentId);
  const planet=unique(planets);if(!planet)return null;
  return unique(entries.filter(e=>e.planet===planet&&(parts.moonIndex==null?role(e)==='planet':role(e)==='moon'&&e.moon.index===parts.moonIndex-1)));
 }
 const api={seed,encodeSegment,parsePath,formatPath,fromEntry,resolve,host,systemName};
 root.EULocationPath=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
