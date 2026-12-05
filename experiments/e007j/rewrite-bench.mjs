import os from 'node:os';import {verifySlice,CERT} from './semantics.mjs';import {customFixture} from './custom-fixture.mjs';
const f=customFixture(),n=f.nodes[0],base=f.certificates[0].certificate[1],deps=new Map();
function median(a){const s=[...a].sort((a,b)=>a-b);return s[Math.ceil(s.length/2)-1];}
for(const steps of [2,8,32,64]){
 const proof=['slice-rewrite-v1',[...Array.from({length:steps-2},()=>({field:'step',path:[],rule:'commute'})),...base]];
 const raw=[],reps=200;
 for(let b=0;b<10;b++){const start=performance.now();for(let i=0;i<reps;i++)verifySlice(n,deps,proof);if(b>=3)raw.push((performance.now()-start)*1000/reps);}
 console.log(JSON.stringify({steps,reps,cpu:os.cpus()[0].model,certificateBytes:Buffer.byteLength(JSON.stringify(proof)),verifyP50Us:median(raw),raw}));
}
