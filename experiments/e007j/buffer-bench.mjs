import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,sumOracle,mapOracle,filterOracle} from './fixtures.mjs';import {FLOW_CERT} from './semantics.mjs';import {CAP,instantiate} from '../e007f/slice.mjs';import {emitSimd,checkSimd} from '../e007f/simd.mjs';import {data} from '../e007f/tasks.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-buffer-bench-'));let p;
try{
 const f=fixture(),sum=f.nodes.find(n=>n.id==='sum'),oracle=(a,p)=>sumOracle(filterOracle(mapOracle(a,p),p),p),flow={id:'process',interface:{kind:'slice-flow',input:'readonly-i32-slice',parameter:'i32',result:'i32'},contract:{primitives:['add-param','filter-gt','sum'],maxLength:CAP},implementation:{stages:['map','filter','sum']},dependencies:['map','filter','sum'].map(id=>({id,assumption:'contract'})),tests:[{args:[[1,-2,3],0],expected:4}]};
 p=new MerkleProject(root,{executable:'typed-components'});p.publish(p.bootstrap([...f.nodes,flow],[...f.certificates,{id:flow.id,certificate:[...FLOW_CERT]}]));const pin=p.pin();
 const resident=instantiate(sum.implementation,emitSimd(sum.implementation),checkSimd);
 for(const n of [256,4096,CAP]){
  const input=data(n,123),array=Array.from(input),param=123,res=resident.load(input),reps=Math.max(2,Math.floor(262144/n));
  for(const task of ['sum','process']){
   const expected=task==='sum'?sumOracle(array,param):oracle(array,param);
   const modes=[['json-array',()=>p.run(pin,task,[array,param])],['typed-buffer',()=>p.runTyped(pin,task,input,param)]];
   if(task==='sum')modes.push(['resident-guest',()=>resident.raw(res,param)]);
   const raw=Object.fromEntries(modes.map(([k])=>[k,[]]));
   for(let b=0;b<10;b++)for(const [k,fn] of modes.slice(b%modes.length).concat(modes.slice(0,b%modes.length))){
    const a=performance.now();let checksum=0;for(let j=0;j<reps;j++)checksum=(checksum+fn())|0;const ns=(performance.now()-a)*1e6/(n*reps);
    if(checksum!==Math.imul(expected,reps))throw Error('benchmark mismatch '+task+' '+k);if(b>=3)raw[k].push(ns);
   }
   console.log(JSON.stringify({n,task,reps,cpu:os.cpus()[0].model,summary:Object.fromEntries(Object.entries(raw).map(([k,a])=>[k,[...a].sort((a,b)=>a-b)[3]])),raw}));
  }
 }
}finally{p?.close();fs.rmSync(root,{recursive:true,force:true});}
