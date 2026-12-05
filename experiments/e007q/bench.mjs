import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture as affine} from '../e006/fixtures.mjs';import {sharedFixture,oracles} from '../e007j/shared-fixture.mjs';import {CERT} from '../e007j/semantics.mjs';import {data} from '../e007f/tasks.mjs';
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor((a.length-1)/2)];
for(const n of [100,1000,10000]){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-optbench-')),modes=['typed-shared-components','typed-optimized-components'],projects=[];
 try{
  const f=sharedFixture(),a=affine(n-f.nodes.length),nodes=[...a.nodes,...f.nodes],certs=[...a.certificates,...f.certificates];
  for(const mode of modes){const dir=path.join(root,mode);fs.mkdirSync(dir);let builds=0;const p=new MerkleProject(dir,{executable:mode,beforeOptimize:()=>builds++});const t=performance.now(),b=p.publish(p.bootstrap(nodes,certs));projects.push({mode,dir,p,bootstrapMs:performance.now()-t,bootstrapBytes:b.newBytes,builds:()=>builds,raw:[]});}
  for(let i=0;i<18;i++)for(const x of i%2?projects.slice().reverse():projects){
   const t=performance.now(),pin=x.p.pin(),c=x.p.stage(pin,[{id:'sum',implementation:{init:0,step:['add','acc',['add','item',['sub',i,i]]]},certificate:[...CERT]}]),v=x.p.publish(c),elapsed=performance.now()-t;
   if(x.mode===modes[1]&&x.builds()!==1)throw Error('unexpected optimization rebuild');
   if(i>=3)x.raw.push({ms:elapsed,bytes:v.newBytes});
  }
  for(const x of projects){
   const head=x.p.pin();x.p.close();x.p=new MerkleProject(x.dir,{executable:x.mode});const t=performance.now(),pin=x.p.pin(),coldMs=performance.now()-t;if(pin.root!==head.root)throw Error('cold mismatch');
   const input=data(65536,123),expected=oracles.process(Array.from(input),7),actual=x.mode===modes[1]?x.p.runOptimized(pin,'process',input,7):x.p.runTyped(pin,'process',input,7);if(actual!==expected)throw Error('result mismatch');
   console.log(JSON.stringify({n,mode:x.mode,cpu:os.cpus()[0].model,bootstrapMs:x.bootstrapMs,bootstrapBytes:x.bootstrapBytes,coldMs,editP50Ms:median(x.raw.map(r=>r.ms)),editP50Bytes:median(x.raw.map(r=>r.bytes)),raw:x.raw}));
  }
 }finally{for(const x of projects)x.p.close();fs.rmSync(root,{recursive:true,force:true});}
}
