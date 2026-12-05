import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture as affine} from '../e006/fixtures.mjs';import {fixture,sumOracle,sumEdit} from './fixtures.mjs';import {data} from '../e007f/tasks.mjs';
function median(a){const s=[...a].sort((a,b)=>a-b);return s[Math.ceil(s.length/2)-1];}
for(const n of [100,1000,10000]){
 const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-typed-bench-'));let p;
 try{
  p=new MerkleProject(r,{executable:'typed-components'});const a=affine(n-4),f=fixture();p.publish(p.bootstrap([...a.nodes,...f.nodes],[...a.certificates,...f.certificates]));
  const raw=[],warmup=3,samples=15;
  for(let i=0;i<samples+warmup;i++){
   // Alternate equivalent source shapes; first edit can add a new module, later historical CAS hits may dedup.
   const e={...sumEdit(i),implementation:{init:0,step:['add','item',['add','acc',['sub',i,i]]]}};const t=performance.now(),pin=p.pin(),t1=performance.now(),c=p.stage(pin,[e]),t2=performance.now(),v=p.publish(c),t3=performance.now();
   const d=p.proposalDetails(c).executable;if(d.compiled!==1||d.linked!==1||d.tested!==4)throw Error('wrong affected closure');
   if(i>=warmup)raw.push({pinMs:t1-t,stageMs:t2-t1,commitMs:t3-t2,fullMs:t3-t,newBytes:v.newBytes});
  }
  const pin=p.pin(),runtime=[];for(const size of [256,4096,65536]){const a=Array.from(data(size,123)),expected=sumOracle(a,0),samples=7,reps=Math.max(2,Math.floor(262144/size)),times=[];
   for(let b=0;b<samples+3;b++){const t=performance.now();for(let j=0;j<reps;j++)if(p.run(pin,'sum',[a,0])!==expected)throw Error('result');if(b>=3)times.push((performance.now()-t)*1e6/(size*reps));}
   runtime.push({size,hostInclusiveNsPerElement:median(times),raw:times});
  }
  console.log(JSON.stringify({n,samples,warmup,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,median(raw.map(r=>r[k]))])),runtime,raw}));
 }finally{p?.close();fs.rmSync(r,{recursive:true,force:true});}
}
