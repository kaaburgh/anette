import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
for(const n of [100,1000,10000])for(const mode of ['ungated','gated']){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-merkle-bench-'));let p;
 try{
  p=new MerkleProject(root,{executable:mode==='gated'});
  const f=fixture(n),a=performance.now();p.publish(p.bootstrap(f.nodes,f.certificates));const bootstrapMs=performance.now()-a;
  const raw=[],warmup=3,samples=8;
  for(let i=0;i<samples+warmup;i++){
   const t=performance.now(),pin=p.pin(),t1=performance.now(),candidate=p.stage(pin,[edit(100000+i)]),t2=performance.now(),r=p.publish(candidate),t3=performance.now();
   if(r.generation!==i+2||p.run(pin,id(1),[5])!==6)throw Error('wrong revision or result');
   const bytes=r.newBytes,objects=r.newObjects;
   if(i>=warmup)raw.push({pinMs:t1-t,stageMs:t2-t1,commitMs:t3-t2,fullMs:t3-t,newBytes:bytes,newObjects:objects});
  }
  const head=p.pin();p.close();p=new MerkleProject(root,{executable:mode==='gated'});const t=performance.now(),cold=p.pin(),coldReplayMs=performance.now()-t;if(cold.snapshot!==head.snapshot||cold.executable!==head.executable)throw Error('cold mismatch');
  console.log(JSON.stringify({n,mode,samples,warmup,bootstrapMs,coldReplayMs,cpu:os.cpus()[0].model,node:process.version,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,summary(raw.map(r=>r[k]))])),raw}));
 }finally{p?.close();fs.rmSync(root,{recursive:true,force:true});}
}
