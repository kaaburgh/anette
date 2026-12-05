import {emit,instantiate} from './slice.mjs';import {checkTranslation} from './translation.mjs';import {tasks,data} from './tasks.mjs';
for(const n of [256,4096,65536]){const a=data(n,123),reps=Math.max(1,Math.floor(4194304/n));for(const t of tasks){
 const rt=instantiate(t.program,undefined,checkTranslation);rt.load(a);const raw=[];let result=0;
 for(let b=0;b<10;b++){const start=performance.now();let checksum=0;for(let j=0;j<reps;j++){const p=(Math.imul(j,1664525)+1013904223)|0;checksum=(checksum+rt.raw(n,p))|0;}const elapsed=(performance.now()-start)*1e6/(n*reps);if(b>=3){raw.push(elapsed);result=checksum;}}
 console.log(JSON.stringify({engine:'wasm',task:t.id,n,reps,checksum:result,raw}));
}}
