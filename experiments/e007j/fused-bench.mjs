import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {sharedFixture,oracles} from './shared-fixture.mjs';import {prepareFused} from './fused.mjs';import {CAP} from '../e007f/slice.mjs';import {data} from '../e007f/tasks.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-fused-bench-'));let p;
try{
 const f=sharedFixture();p=new MerkleProject(root,{executable:'typed-shared-components'});p.publish(p.bootstrap(f.nodes,f.certificates));const pin=p.pin();
 for(const n of [256,4096,CAP])for(const id of ['odd','process']){
  const t=performance.now(),fused=prepareFused(p,pin,id),prepareMs=performance.now()-t,input=data(n,123),reps=Math.max(1,Math.floor(4194304/n));
  const modes=[['staged',param=>p.runTyped(pin,id,input,param)],['fused',param=>fused.run(input,param)]],raw={staged:[],fused:[]};let expected;
  for(let b=0;b<10;b++)for(const [mode,fn] of b%2?modes.slice().reverse():modes){let checksum=0;const start=performance.now();for(let j=0;j<reps;j++){const param=(Math.imul(j,1664525)+1013904223)|0;checksum=(checksum+fn(param))|0;}const ns=(performance.now()-start)*1e6/(n*reps);if(expected===undefined)expected=checksum;if(expected!==checksum)throw Error('checksum');if(b>=3)raw[mode].push(ns);}
  console.log(JSON.stringify({n,id,reps,prepareMs,artifactBytes:fused.artifact().length,cpu:os.cpus()[0].model,summary:Object.fromEntries(Object.entries(raw).map(([k,a])=>[k,[...a].sort((a,b)=>a-b)[3]])),raw}));
 }
}finally{p?.close();fs.rmSync(root,{recursive:true,force:true});}
