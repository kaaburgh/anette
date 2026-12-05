// E001 mechanism spike. Only trusted, pure i32-add modules are constructed.
const header = [0,97,115,109,1,0,0,0];
const i32 = 0x7f;
function uleb(n) {
  const out=[]; do { const b=n & 127; n >>>= 7; out.push(b | (n ? 128 : 0)); } while(n); return out;
}
function sleb(n) {
  const out=[]; for (;;) { const b=n & 127; n >>= 7; const done=(n===0 && !(b&64)) || (n===-1 && !!(b&64)); out.push(b | (done?0:128)); if(done) return out; }
}
const section=(id,b)=>[id,...uleb(b.length),...b];
const name=s=>[...uleb(s.length),...Buffer.from(s)]; // ASCII names only
const type=(params)=>[0x60,params.length,...params,1,i32];
const body=b=>[...uleb(b.length+2),0,...b,0x0b];
const exportFn=(index)=>[1,...name('run'),0,index];
function leafBytes(delta) {
  return Uint8Array.from([...header,...section(1,[1,...type([i32])]),...section(3,[1,0]),...section(7,exportFn(0)),...section(10,[1,...body([0x20,0,0x41,...sleb(delta),0x6a])])]);
}
function callerBytes() {
  // run(snapshot, x) = dispatch(snapshot, 1, dispatch(snapshot, 0, x))
  return Uint8Array.from([...header,...section(1,[2,...type([i32,i32,i32]),...type([i32,i32])]),...section(2,[1,...name('host'),...name('dispatch'),0,0]),...section(3,[1,1]),...section(7,exportFn(1)),...section(10,[1,...body([0x20,0,0x41,1,0x20,0,0x41,0,0x20,1,0x10,0,0x10,0])])]);
}
const now=()=>performance.now();
const validI32=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
export class Runtime {
  #snapshots=new Map(); #published=new Set(); #cache=new Map(); #active=0; #next=1; #caller; #counts={callerCompiles:0,leafCompiles:0,cacheHits:0};
  constructor() {
    const mod=new WebAssembly.Module(callerBytes()); this.#counts.callerCompiles++;
    this.#caller=new WebAssembly.Instance(mod,{host:{dispatch:(id,slot,x)=>this.#snapshots.get(id)[slot](x)}}).exports.run;
    this.activate(this.stage({transform:1,offset:10}));
  }
  get active(){return this.#active;}
  get counts(){return {...this.#counts};}
  stage(changes, base=this.#active) {
    if(!changes || Object.getPrototypeOf(changes)!==Object.prototype) throw new TypeError('expected plain changes object');
    const entries=Object.entries(changes);
    for(const [key,value] of entries) if(!['transform','offset'].includes(key)||!validI32(value)) throw new TypeError('invalid component or i32 implementation');
    if(base!==0&&!this.#snapshots.has(base)) throw new Error('unknown base');
    const slots=base===0?[]:[...this.#snapshots.get(base)];
    const timing={validationMs:0,compileMs:0,instantiateMs:0};
    for(const [key,delta] of entries){
      let fn=this.#cache.get(delta);
      if(fn){this.#counts.cacheHits++;}else{
        const bytes=leafBytes(delta); let t=now();
        if(!WebAssembly.validate(bytes)) throw new Error('invalid Wasm'); timing.validationMs+=now()-t;
        t=now();const mod=new WebAssembly.Module(bytes);timing.compileMs+=now()-t;this.#counts.leafCompiles++;
        t=now();fn=new WebAssembly.Instance(mod).exports.run;timing.instantiateMs+=now()-t;this.#cache.set(delta,fn);
      }
      slots[key==='transform'?0:1]=fn;
    }
    if(typeof slots[0]!=='function'||typeof slots[1]!=='function') throw new Error('incomplete snapshot');
    if(this.#next>2147483647) throw new Error('snapshot ID exhausted');
    const id=this.#next++;this.#snapshots.set(id,Object.freeze(slots));return Object.freeze({id,base,...timing});
  }
  activate(candidate){
    if(!candidate||!this.#snapshots.has(candidate.id)||candidate.base!==this.#active) throw new Error('invalid or stale candidate');
    // Candidate handles are internal to this spike; not an authorization boundary.
    this.#published.add(candidate.id);
    this.#active=candidate.id;
  }
  rollback(id) {
    if (!this.#published.has(id)) throw new Error('snapshot was never published');
    this.#active = id;
  }
  pin(id=this.#active){if(!this.#snapshots.has(id))throw new Error('unknown snapshot');return x=>{if(!validI32(x))throw new TypeError('expected i32');return this.#caller(id,x);};}
}
