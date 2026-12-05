import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DurableProject} from '../e006/durable.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';import {prepareExecutable} from './wasm.mjs';
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
for(const n of [100,1000])for(const gated of [false,true]){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-gate-bench-'));let p;
 try{
  let gateMs=0,gateCalls=0;
  const gate=(records,b)=>{const a=performance.now(),out=prepareExecutable(records,b);gateMs+=performance.now()-a;gateCalls++;return out;};
  p=new DurableProject(root,gated?{executableGate:gate}:{});
  const f=fixture(n);p.publish(p.bootstrap(f.nodes,f.certificates));const raw=[],warmup=3,samples=15;
  for(let i=0;i<warmup+samples;i++){
   gateMs=0;gateCalls=0;const a=performance.now(),pin=p.pin(),b=performance.now(),candidate=p.stage(pin,[edit(100000+i)]),c=performance.now(),v=p.publish(candidate),d=performance.now();
   if(v.generation!==i+2||p.run(pin,id(1),[5])!==6)throw Error('unexpected revision or result');
   if(gated&&gateCalls!==2)throw Error('gate not executed for pin and stage');
   if(i>=warmup)raw.push({pinMs:b-a,stageMs:c-b,commitMs:d-c,fullMs:d-a,gateMs});
  }
  console.log(JSON.stringify({n,gated,warmup,samples,cpu:os.cpus()[0].model,node:process.version,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,summary(raw.map(r=>r[k]))])),raw}));
 }finally{p?.close();fs.rmSync(root,{recursive:true,force:true});}
}
