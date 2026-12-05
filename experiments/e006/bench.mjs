import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DurableProject} from './durable.mjs';import {fixture,edit,id} from './fixtures.mjs';
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
for(const n of [100,1000])for(const mode of ['full','incremental']){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-durable-bench-'));let p;
 try{
  p=new DurableProject(root,{mode});const f=fixture(n),t0=performance.now(),b=p.bootstrap(f.nodes,f.certificates);p.publish(b);const bootstrapMs=performance.now()-t0,raw=[],warmup=3,samples=15;
  for(let i=0;i<samples+warmup;i++){
   const a=performance.now(),pin=p.pin(),b0=performance.now(),candidate=p.stage(pin,[edit(100000+i)]),b1=performance.now(),r=p.publish(candidate),b2=performance.now();
   if(r.generation!==i+2||p.run(pin,id(1),[5])!==6)throw Error('incorrect generation or old pin');
   if(i>=warmup)raw.push({pinReplayMs:b0-a,prepareReplayAndCasMs:b1-b0,commitMs:b2-b1,fullMs:b2-a});
  }
  const bytes=fs.readdirSync(path.join(root,'blobs')).reduce((n,f)=>n+fs.statSync(path.join(root,'blobs',f)).size,0);
  console.log(JSON.stringify({n,mode,stats:p.stats,warmup,samples,bootstrapMs,blobs:fs.readdirSync(path.join(root,'blobs')).length,blobBytes:bytes,cpu:os.cpus()[0].model,node:process.version,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,summary(raw.map(r=>r[k]))])),raw}));
 }finally{p?.close();fs.rmSync(root,{recursive:true,force:true});}
}
