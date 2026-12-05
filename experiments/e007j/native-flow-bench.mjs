import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {sharedFixture,oracles} from './shared-fixture.mjs';import {customFixture,combined} from './custom-fixture.mjs';import {sumOracle} from './fixtures.mjs';import {CAP} from '../e007f/slice.mjs';import {data} from '../e007f/tasks.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-flow-native-')),projects=[];
try{
 const f=sharedFixture(),custom=customFixture();
 for(const mode of ['typed-components','typed-shared-components']){const dir=path.join(root,mode);fs.mkdirSync(dir);const p=new MerkleProject(dir,{executable:mode});p.publish(p.bootstrap([...f.nodes,...custom.nodes],[...f.certificates,...custom.certificates]));projects.push({mode,p,pin:p.pin()});}
 for(const n of [256,4096,CAP]){
  const input=data(n,123),array=Array.from(input),reps=Math.max(1,Math.floor(4194304/n));
  for(const [task,oracle] of [['sum',sumOracle],['odd',oracles.odd],['process',oracles.process],['custom-flow',combined]]){
   for(const p of [-2147483648,-1,0,1,2147483647])for(const x of projects)if(x.p.runTyped(x.pin,task,input,p)!==oracle(array,p))throw Error('preflight');
   const raw=Object.fromEntries(projects.map(x=>[x.mode,[]]));let expected;
   for(let b=0;b<10;b++)for(const {mode,p,pin} of b%2?projects.slice().reverse():projects){
    let checksum=0;const start=performance.now();
    for(let j=0;j<reps;j++){const param=(Math.imul(j,1664525)+1013904223)|0;checksum=(checksum+p.runTyped(pin,task,input,param))|0;}
    const ns=(performance.now()-start)*1e6/(n*reps);if(expected===undefined)expected=checksum;if(expected!==checksum)throw Error('timed checksum');if(b>=3)raw[mode].push(ns);
   }
   for(const [engine,a] of Object.entries(raw))console.log(JSON.stringify({engine,task,n,reps,checksum:expected,raw:a}));
  }
 }
}finally{for(const {p} of projects)p.close();fs.rmSync(root,{recursive:true,force:true});}
