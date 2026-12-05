import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {sharedFixture,oracles} from './shared-fixture.mjs';import {sumOracle} from './fixtures.mjs';import {CAP} from '../e007f/slice.mjs';import {data} from '../e007f/tasks.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-shared-bench-')),projects=[];
try{
 const f=sharedFixture();for(const mode of ['typed-components','typed-shared-components']){const dir=path.join(root,mode);fs.mkdirSync(dir);const p=new MerkleProject(dir,{executable:mode});p.publish(p.bootstrap(f.nodes,f.certificates));projects.push({mode,p,pin:p.pin()});}
 for(const n of [256,4096,CAP]){
  const input=data(n,123),param=123,reps=Math.max(2,Math.floor(1048576/n));
  for(const [id,oracle] of [['sum',sumOracle],['odd',oracles.odd],['process',oracles.process],['double',oracles.double]]){
   const expected=oracle(Array.from(input),param),array=Array.isArray(expected),expectedCheck=array?expected.reduce((a,x)=>(a+x)|0,0):expected;
   for(const {p,pin} of projects){const actual=p.runTyped(pin,id,input,param);if(JSON.stringify(array?Array.from(actual):actual)!==JSON.stringify(expected))throw Error('preflight mismatch');}
   const raw=Object.fromEntries(projects.map(x=>[x.mode,[]]));
   for(let b=0;b<10;b++)for(const {mode,p,pin} of b%2?projects.slice().reverse():projects){
    let checksum=0;const t=performance.now();
    for(let i=0;i<reps;i++){const value=p.runTyped(pin,id,input,param);checksum=(checksum+(array?value[0]??0:value))|0;}
    const ns=(performance.now()-t)*1e6/(n*reps),check=array?expected[0]??0:expectedCheck;
    if(checksum!==Math.imul(check,reps))throw Error('timed result mismatch');if(b>=3)raw[mode].push(ns);
   }
   console.log(JSON.stringify({n,id,reps,cpu:os.cpus()[0].model,summary:Object.fromEntries(Object.entries(raw).map(([k,a])=>[k,[...a].sort((a,b)=>a-b)[3]])),raw}));
  }
 }
}finally{for(const {p} of projects)p.close();fs.rmSync(root,{recursive:true,force:true});}
