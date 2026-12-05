// Deterministic lowering of E005's restricted affine SSA IR. No arbitrary Wasm input.
import {createHash} from 'node:crypto';
import {ProofProject} from '../e005/project.mjs';
import {DurableProject} from '../e006/durable.mjs';
import {checkedInputs} from '../e005/proof.mjs';
import {developmentChecker,checkRelease} from './translation.mjs';
const HEADER=Buffer.from([0,97,115,109,1,0,0,0]),I32=0x7f;
const sha=b=>createHash('sha256').update(b).digest('hex');
const bytes=(...xs)=>Buffer.from(xs);
function uleb(n){if(!Number.isSafeInteger(n)||n<0||n>0xffffffff)throw Error('invalid u32');const out=[];do{const b=n%128;n=Math.floor(n/128);out.push(b|(n?128:0));}while(n);return Buffer.from(out);}
function sleb(n){if(!Number.isInteger(n)||n< -2147483648||n>2147483647)throw Error('invalid i32');const out=[];for(;;){const b=n&127;n>>=7;const done=(n===0&&!(b&64))||(n===-1&&!!(b&64));out.push(b|(done?0:128));if(done)return Buffer.from(out);}}
const cat=a=>Buffer.concat(a);
const vec=a=>cat([uleb(a.length),...a]);
const sec=(i,b)=>cat([bytes(i),uleb(b.length),b]);
const str=s=>{const b=Buffer.from(s,'utf8');return cat([uleb(b.length),b]);};
const get=i=>cat([bytes(0x20),uleb(i)]),set=i=>cat([bytes(0x21),uleb(i)]),constant=x=>cat([bytes(0x41),sleb(x)]);
const type=n=>cat([bytes(0x60),uleb(n),Buffer.alloc(n,I32),bytes(1,I32)]);
function layout(records){
 const entries=records.map((r,index)=>({...r,index})),map=new Map(entries.map(r=>[r.node.id,r]));
 if(map.size!==entries.length||entries.length===0)throw Error('invalid layout');
 // Cost/depth computed from actual calls, independent of certificate assumptions.
 const done=new Map(),active=new Set();
 function measure(id){
  if(done.has(id))return done.get(id);
  if(active.has(id))throw Error('cyclic executable graph');
  if(active.size>=128)throw Error('executable depth budget');
  const r=map.get(id);if(!r)throw Error('missing executable callee');active.add(id);let cost=1+r.node.implementation.ops.length,depth=1;
  for(const op of r.node.implementation.ops)if(op.op==='call'){const d=measure(op.callee);cost+=d.cost;depth=Math.max(depth,1+d.depth);if(cost>100000||depth>128)throw Error('executable resource budget');}
  active.delete(id);const d={cost,depth};done.set(id,d);return d;
 }
 for(const r of entries)measure(r.node.id);
 return {entries,map,identity:sha(Buffer.from(JSON.stringify(entries.map(r=>r.node.id))))};
}
function typeTable(arities){
 const a=[...new Set(arities)].sort((a,b)=>a-b),index=new Map(a.map((x,i)=>[x,i]));return {section:sec(1,vec(a.map(type))),index};
}
function functionBody(node,mode,table,types){
 const dev=mode==='development',extra=dev?1:0,n=node.interface.params,ops=node.implementation.ops,code=[];
 const reg=i=>get(i+extra);
 for(let j=0;j<ops.length;j++){
  const op=ops[j];switch(op.op){
   case 'const':code.push(constant(op.value));break;
   case 'add':case 'sub':code.push(reg(op.args[0]),reg(op.args[1]),bytes(op.op==='add'?0x6a:0x6b));break;
   case 'scale':code.push(reg(op.arg),constant(op.factor),bytes(0x6c));break;
   case 'call':{
    const callee=table.map.get(op.callee);if(!callee||op.args.length!==callee.node.interface.params)throw Error('invalid call');
    if(dev){
     code.push(get(0),...op.args.map(reg),get(0),constant(callee.index),bytes(0x6a),bytes(0x11),uleb(types.index.get(callee.node.interface.params+1)),bytes(0));
    }else code.push(...op.args.map(reg),bytes(0x10),uleb(callee.index));
    break;
   }
   default:throw Error('unsupported verified op '+op.op);
  }
  code.push(set(n+extra+j));
 }
 code.push(reg(node.implementation.result),bytes(0x0b));
 const localDecl=ops.length?cat([bytes(1),uleb(ops.length),bytes(I32)]):bytes(0);
 const body=cat([localDecl,...code]);return cat([uleb(body.length),body]);
}
function emitLeaf(node,table){
 const arities=[node.interface.params+1,...node.implementation.ops.filter(o=>o.op==='call').map(o=>table.map.get(o.callee).node.interface.params+1)],types=typeTable(arities);
 const importTable=cat([str('host'),str('table'),bytes(1,0x70,0),uleb(0)]);
 return cat([HEADER,types.section,sec(2,vec([importTable])),sec(3,vec([uleb(types.index.get(node.interface.params+1))])),sec(7,vec([cat([str('run'),bytes(0),uleb(0)])])),sec(10,vec([functionBody(node,'development',table,types)]))]);
}
function emitRelease(table){
 const types=typeTable(table.entries.map(r=>r.node.interface.params));
 return cat([HEADER,types.section,sec(3,vec(table.entries.map(r=>uleb(types.index.get(r.node.interface.params))))),sec(7,vec(table.entries.map(r=>cat([str(r.node.id),bytes(0),uleb(r.index)])))),sec(10,vec(table.entries.map(r=>functionBody(r.node,'release',table,types))))]);
}
function compile(b){if(!WebAssembly.validate(b))throw Error('internal Wasm lowering invalid');return new WebAssembly.Module(b);}
// Trusted gate for durable publication: check actual bytes, compile, instantiate,
 // and run the independent acceptance examples against the executable.
 // Existing bytes are checked rather than silently replaced on recovery.
export function prepareExecutable(records,existing){
 const l=layout(records),nodes=l.entries.map(r=>r.node),b=existing===undefined?emitRelease(l):Buffer.from(existing);
 checkRelease(b,nodes);
 const instance=new WebAssembly.Instance(compile(b));
 for(const n of nodes)for(const t of n.tests){
  const args=checkedInputs(n.interface,n.contract,t.args),actual=instance.exports[n.id](...args);
  if(actual!==t.expected)throw Error('executable acceptance test failed: '+n.id);
 }
 return Buffer.from(b);
}
export class VerifiedWasmRuntime{
 #project;#table;#layoutId=null;#cache=new Map();#pins=new WeakMap();#free=[];#maxCacheEntries;#stats={developmentCompiles:0,developmentHits:0,releaseCompiles:0,translationChecks:0,slots:0,liveSlots:0,reusedRanges:0,cacheEvictions:0};
 constructor(project,{maxSlots=1000000,maxCacheEntries=8192}={}){
  if(!Number.isSafeInteger(maxCacheEntries)||maxCacheEntries<1)throw Error('invalid cache capacity');this.#maxCacheEntries=maxCacheEntries;
  if(!(project instanceof ProofProject)&&!(project instanceof DurableProject))throw Error('trusted verified project required');this.#project=project;this.#table=new WebAssembly.Table({initial:0,maximum:maxSlots,element:'anyfunc'});
 }
 get stats(){return {...this.#stats,cacheEntries:this.#cache.size};}
 #snapshotId(revision){return this.#project instanceof DurableProject?revision.snapshot:revision.snapshot.id;}
 #layout(revision){const l=layout(this.#project.exportVerified(revision));if(this.#layoutId!==null&&this.#layoutId!==l.identity)throw Error('executable topology changed');this.#layoutId=l.identity;return l;}
 development(revision){
  const l=this.#layout(revision),compiled=[],check=developmentChecker(l.entries.map(r=>r.node));
  for(const r of l.entries){
   const key='dev-v1:'+l.identity+':'+r.codegenKey;
   let artifact=this.#cache.get(key);
   if(!artifact){const b=emitLeaf(r.node,l);check(b,r.node);this.#stats.translationChecks++;const mod=compile(b),instance=new WebAssembly.Instance(mod,{host:{table:this.#table}});artifact={fn:instance.exports.run,digest:sha(b),size:b.length,bytes:b};this.#cache.set(key,artifact);this.#stats.developmentCompiles++;if(this.#cache.size>this.#maxCacheEntries){this.#cache.delete(this.#cache.keys().next().value);this.#stats.cacheEvictions++;}}
   else{this.#stats.developmentHits++;this.#cache.delete(key);this.#cache.set(key,artifact);}
   compiled.push(artifact);
  }
  // Old slot ranges are immutable. Never rewrite a slot referenced by an old pin.
  const reused=this.#free.length>0,base=reused?this.#free.pop():this.#table.grow(compiled.length);
  try{for(let i=0;i<compiled.length;i++)this.#table.set(base+i,compiled[i].fn);}catch(e){for(let i=0;i<compiled.length;i++)this.#table.set(base+i,null);this.#free.push(base);throw e;}
  if(reused)this.#stats.reusedRanges++;this.#stats.slots=this.#table.length;this.#stats.liveSlots+=compiled.length;
  const pin=Object.freeze({mode:'development',snapshot:this.#snapshotId(revision),base,components:compiled.length});
  this.#pins.set(pin,{l,compiled,base});return pin;
 }
 release(revision){
  const l=this.#layout(revision),b=emitRelease(l);checkRelease(b,l.entries.map(r=>r.node));this.#stats.translationChecks++;const mod=compile(b),instance=new WebAssembly.Instance(mod);this.#stats.releaseCompiles++;
  const pin=Object.freeze({mode:'release',snapshot:this.#snapshotId(revision),digest:sha(b),size:b.length,components:l.entries.length});
  this.#pins.set(pin,{l,exports:instance.exports,bytes:b});return pin;
 }
 // Single-owner, synchronous execution only: caller must release after its last use.
 dispose(pin){const p=this.#known(pin);if(pin.mode==='development'){for(let i=0;i<p.compiled.length;i++)this.#table.set(p.base+i,null);this.#free.push(p.base);this.#stats.liveSlots-=p.compiled.length;}this.#pins.delete(pin);}
 #known(pin){const p=this.#pins.get(pin);if(!p)throw Error('unknown executable pin');return p;}
 inspect(pin,id){const p=this.#known(pin),r=p.l.map.get(id);if(!r)throw Error('unknown component');return pin.mode==='development'?{slot:p.base+r.index,digest:p.compiled[r.index].digest,size:p.compiled[r.index].size}:{digest:pin.digest,index:r.index};}
 developmentArtifact(pin,id){const p=this.#known(pin),r=p.l.map.get(id);if(pin.mode!=='development'||!r)throw Error('development artifact required');return Buffer.from(p.compiled[r.index].bytes);}
 artifact(pin){const p=this.#known(pin);if(pin.mode!=='release')throw Error('release artifact required');return Buffer.from(p.bytes);}
 run(pin,id,args){
  const p=this.#known(pin),r=p.l.map.get(id);if(!r)throw Error('unknown component');
  const xs=checkedInputs(r.node.interface,r.node.contract,args);
  return pin.mode==='development'?p.compiled[r.index].fn(p.base,...xs):p.exports[id](...xs);
 }
}

// Per-component modules use statically typed Wasm function imports. No shared mutable table.
export function emitComponent(node,read){
 const imports=node.dependencies.map(d=>read(d.id)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const map=new Map(imports.map((n,index)=>[n.id,{node:n,index}]));
 const types=typeTable([node.interface.params,...imports.map(n=>n.interface.params)]);
 const imp=imports.map(n=>cat([str('deps'),str(n.id),bytes(0),uleb(types.index.get(n.interface.params))]));
 return cat([HEADER,types.section,sec(2,vec(imp)),sec(3,vec([uleb(types.index.get(node.interface.params))])),sec(7,vec([cat([str('run'),bytes(0),uleb(imports.length)])])),sec(10,vec([functionBody(node,'release',{map},types)]))]);
}
