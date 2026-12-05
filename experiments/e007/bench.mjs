import os from 'node:os';import {ProofProject} from '../e005/project.mjs';import {VerifiedWasmRuntime} from './wasm.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';
function publish(p,c){for(const k of p.pending(c).verify)p.verify(c,k,p.derive(c,k));for(const k of p.pending(c).test)if(p.test(c,k).status!=='passed')throw Error('test failed');return p.publish(c);}
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
for(const n of [100,1000]){
 const f=fixture(n),p=new ProofProject(f.nodes),v0=publish(p,p.bootstrap),rt=new VerifiedWasmRuntime(p);let v=v0;
 let t=performance.now(),d=rt.development(v),initialDevMs=performance.now()-t;t=performance.now();let r=rt.release(v),initialReleaseMs=performance.now()-t;
 const raw=[],warmup=3,samples=20;
 for(let i=0;i<warmup+samples;i++){
  const e=edit(100000+i),a=performance.now(),staged=p.stage(v,[{id:e.id,implementation:e.implementation}]);v=publish(p,staged.candidate);const b=performance.now(),prev=rt.stats;
  const previousD=d,previousR=r,d0=performance.now();d=rt.development(v);const d1=performance.now();r=rt.release(v);const r1=performance.now();
  rt.dispose(previousD);rt.dispose(previousR);
  if(rt.stats.developmentCompiles!==prev.developmentCompiles+1||rt.run(d,id(1),[5])!==6||rt.run(r,id(1),[5])!==6)throw Error('compile or execution mismatch');
  if(i>=warmup)raw.push({proofAndTestsMs:b-a,devPrepareMs:d1-d0,releasePrepareMs:r1-d1,releaseBytes:r.size});
 }
 // Public host API incl precondition checking; not guest-only throughput or a Rust baseline.
 const modes=[['interpreter',x=>p.run(v,id(1),[x])],['development',x=>rt.run(d,id(1),[x])],['release',x=>rt.run(r,id(1),[x])]],callRaw={interpreter:[],development:[],release:[]},calls=200000;
 for(let j=0;j<7;j++)for(const [k,fn] of modes.slice(j%3).concat(modes.slice(0,j%3))){let checksum=0;for(let i=0;i<10000;i++)fn(i%100);const a=performance.now();for(let i=0;i<calls;i++)checksum+=fn(i%100);if(checksum!==calls*50.5)throw Error('checksum');callRaw[k].push((performance.now()-a)*1e6/calls);}
 console.log(JSON.stringify({n,warmup,samples,calls,batches:7,cpu:os.cpus()[0].model,node:process.version,initialDevMs,initialReleaseMs,stats:rt.stats,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,summary(raw.map(r=>r[k]))])),hostCallNs:Object.fromEntries(Object.entries(callRaw).map(([k,a])=>[k,summary(a)])),raw,callRaw}));
}
