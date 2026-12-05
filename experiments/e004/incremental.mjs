// E004b: fixed-topology immutable DAG. No proof/publication claims.
import {createHash} from 'node:crypto';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const FIELDS=['interface','contract','implementation','tests'];
const ENV=['irSemantics','compiler','target','flags','verifier','policy','testEnvironment'];
const KINDS=['codegen','verify','test'];
function canonical(x){
  if(x===null||typeof x==='string'||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)))return JSON.stringify(x);
  if(Array.isArray(x)){if(Object.keys(x).length!==x.length||Array.from({length:x.length},(_,i)=>Object.hasOwn(x,i)).includes(false))throw Error('sparse/non-JSON array');return '['+x.map(canonical).join(',')+']';}
  if(x&&Object.getPrototypeOf(x)===Object.prototype)return '{'+Object.keys(x).sort(cmp).map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  throw Error('non-JSON value');
}
const h=(domain,value)=>createHash('sha256').update('e004b:'+domain+'\0'+canonical(value)).digest('hex');
function deepFreeze(x){if(x&&typeof x==='object'){for(const v of Object.values(x))deepFreeze(v);Object.freeze(x);}return x;}
const copy=x=>deepFreeze(JSON.parse(canonical(x)));
const validId=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(x);
function leaf(record){return Object.freeze({record,digest:h('leaf',record.digest)});}
function branch(left,right){return Object.freeze({left,right,digest:h('branch',[left.digest,right.digest])});}
function build(records,lo=0,hi=records.length){if(hi-lo===1)return leaf(records[lo]);const m=(lo+hi)>>1;return branch(build(records,lo,m),build(records,m,hi));}
function get(root,i,lo,hi){while(hi-lo>1){const m=(lo+hi)>>1;if(i<m){root=root.left;hi=m;}else{root=root.right;lo=m;}}return root.record;}
// The dependency worklist reads an overlay. Hash each touched Merkle branch
// just once, after the final records are known. Untouched subtrees are shared.
function applyRecords(root, changes, begin, end, lo, hi) {
  if (begin === end) return root;
  if (hi - lo === 1) return leaf(changes[begin][1]);
  const mid = (lo + hi) >> 1;
  let a = begin;
  let b = end;
  while (a < b) {
    const m = (a + b) >> 1;
    if (changes[m][0] < mid) a = m + 1;
    else b = m;
  }
  return branch(
    applyRecords(root.left, changes, begin, a, lo, mid),
    applyRecords(root.right, changes, a, end, mid, hi),
  );
}
class MinHeap{
  #a=[];
  get size(){return this.#a.length;}
  push(v){const a=this.#a;let i=a.length;a.push(v);while(i>0){const p=(i-1)>>1;if(a[p]<=v)break;a[i]=a[p];i=p;}a[i]=v;}
  pop(){const a=this.#a,r=a[0],v=a.pop();if(a.length){let i=0;while(2*i+1<a.length){let j=2*i+1;if(j+1<a.length&&a[j+1]<a[j])j++;if(a[j]>=v)break;a[i]=a[j];i=j;}a[i]=v;}return r;}
}
export class IncrementalGraph{
  #ids;#index;#deps;#parents;#order;#rank;#env;#envHash;#topology;#roots=new WeakMap();#initial;
  constructor(nodes,environment){
    if(!Array.isArray(nodes)||nodes.length<1||nodes.length>1000000)throw Error('invalid graph size');
    if(!environment||ENV.some(k=>!Object.hasOwn(environment,k)))throw Error('missing environment');
    this.#env=copy(environment);this.#envHash=h('environment',this.#env);
    const by=new Map();for(const n of nodes){if(!n||!validId(n.id)||by.has(n.id)||FIELDS.some(k=>!Object.hasOwn(n,k))||!Array.isArray(n.dependencies))throw Error('invalid node');by.set(n.id,n);}
    this.#ids=[...by.keys()].sort(cmp);this.#index=new Map(this.#ids.map((id,i)=>[id,i]));
    this.#deps=this.#ids.map(id=>{const ds=by.get(id).dependencies.map(d=>{if(!d||!this.#index.has(d.id)||!['contract','implementation'].includes(d.assumption))throw Error('invalid dependency');return {index:this.#index.get(d.id),assumption:d.assumption};}).sort((a,b)=>a.index-b.index);if(new Set(ds.map(d=>d.index)).size!==ds.length)throw Error('duplicate dependency');return ds;});
    this.#parents=this.#ids.map(()=>[]);for(let i=0;i<this.#ids.length;i++)for(const d of this.#deps[i])this.#parents[d.index].push(i);
    const remaining=this.#deps.map(d=>d.length),queue=[];remaining.forEach((v,i)=>{if(!v)queue.push(i);});this.#order=[];for(let p=0;p<queue.length;p++){const i=queue[p];this.#order.push(i);for(const j of this.#parents[i])if(--remaining[j]===0)queue.push(j);}
    if(this.#order.length!==this.#ids.length)throw Error('cycle');this.#rank=[];this.#order.forEach((i,r)=>{this.#rank[i]=r;});
    this.#topology=h('topology',[this.#ids,this.#deps]);
    const records=[];for(const i of this.#order)records[i]=this.#record(i,copy(Object.fromEntries(FIELDS.map(k=>[k,by.get(this.#ids[i])[k]]))),j=>records[j]);
    this.#initial=this.#handle(build(records));
  }
  get initial(){return this.#initial;}
  #handle(root){const handle=Object.freeze({id:h('snapshot',[this.#topology,this.#envHash,root.digest]),size:this.#ids.length});this.#roots.set(handle,root);return handle;}
  #root(s){const r=this.#roots.get(s);if(!r)throw Error('foreign snapshot');return r;}
  #lookup(id){const i=this.#index.get(id);if(i===undefined)throw Error('unknown component '+id);return i;}
  #record(i,fields,read){
    const env=this.#env,id=this.#ids[i],own={abi:h('abi',fields.interface),contract:h('contract',[fields.interface,fields.contract]),implementation:h('impl',[env.irSemantics,fields.implementation])};
    const deps=this.#deps[i].map(d=>({d,r:read(d.index)}));
    const footprint=h('footprint',[id,own,deps.map(({d,r})=>[this.#ids[d.index],d.assumption,r.footprint])]);
    const keys={
      codegen:h('codegen',[own.abi,own.implementation,deps.map(({d,r})=>[this.#ids[d.index],d.assumption,r.own.abi,...(d.assumption==='implementation'?[r.footprint]:[])]),env.compiler,env.target,env.flags]),
      verify:h('verify',[own,deps.map(({d,r})=>[this.#ids[d.index],d.assumption,r.own.abi,r.own.contract,...(d.assumption==='implementation'?[r.footprint]:[])]),env.verifier,env.policy,env.irSemantics]),
      test:h('test',[fields.tests,footprint,env.testEnvironment,env.compiler,env.target,env.flags,env.verifier,env.policy])
    };
    return deepFreeze({fields,own,footprint,keys,digest:h('record',[fields,own,footprint,keys])});
  }
  inspect(s,id){const i=this.#lookup(id);return get(this.#root(s),i,0,this.#ids.length);}
  export(s){const r=this.#root(s);return this.#ids.map((id,i)=>({id,...get(r,i,0,this.#ids.length).fields,dependencies:this.#deps[i].map(d=>({id:this.#ids[d.index],assumption:d.assumption}))}));}
  update(s,changes){
    const root=this.#root(s);const n=this.#ids.length;if(!Array.isArray(changes))throw Error('expected edits');
    const patches=new Map(),heap=new MinHeap(),queued=new Set();
    const overlay = new Map();
    const read = i => overlay.get(i) ?? get(root, i, 0, n);
    function enqueue(i,rank){if(!queued.has(i)){queued.add(i);heap.push(rank);}}
    for(const c of changes){if(!c||!c.patch||Object.getPrototypeOf(c.patch)!==Object.prototype||Object.keys(c.patch).some(k=>!FIELDS.includes(k)))throw Error('invalid patch; topology edits require rebuild');const i=this.#lookup(c.id);if(patches.has(i))throw Error('duplicate edit');patches.set(i,copy(c.patch));enqueue(i,this.#rank[i]);}
    const impact={codegen:[],verify:[],test:[]};let visited=0,rewritten=0,edgesScanned=0;
    while(heap.size){
      const i=this.#order[heap.pop()];visited++;const old=read(i),fields=patches.has(i)?copy({...old.fields,...patches.get(i)}):old.fields;
      const next=this.#record(i,fields,read);if(next.digest===old.digest)continue;
      for(const k of KINDS)if(next.keys[k]!==old.keys[k])impact[k].push(this.#ids[i]);
      overlay.set(i,next);rewritten++;
      if(old.footprint!==next.footprint){for(const p of this.#parents[i]){edgesScanned++;enqueue(p,this.#rank[p]);}}
    }
    for(const k of KINDS)impact[k].sort(cmp);
    const records = [...overlay].sort((a, b) => a[0] - b[0]);
    const nextRoot = applyRecords(root, records, 0, records.length, 0, n);
    return {snapshot:this.#handle(nextRoot),impact,stats:{visited,rewritten,edgesScanned}};
  }
}
