import {emit,instantiate} from './slice.mjs';import {checkTranslation} from './translation.mjs';import {emitSimd,checkSimd} from './simd.mjs';import {tasks,data} from './tasks.mjs';
for(const n of [256,4096,65536]){const a=data(n,123),reps=Math.max(1,Math.floor(4194304/n));for(const t of tasks.filter(t=>['sum','count'].includes(t.id))){
 const modes=[['anette-scalar',instantiate(t.program,undefined,checkTranslation)],['anette-simd',instantiate(t.program,emitSimd(t.program),checkSimd)]];
 for(const [,rt] of modes)rt.load(a);
 const raw=Object.fromEntries(modes.map(([k])=>[k,[]]));let expected;
 for(let b=0;b<10;b++)for(const [k,rt] of b%2?modes.slice().reverse():modes){const start=performance.now();let checksum=0;for(let j=0;j<reps;j++){const p=(Math.imul(j,1664525)+1013904223)|0;checksum=(checksum+rt.raw(n,p))|0;}const elapsed=(performance.now()-start)*1e6/(n*reps);if(expected===undefined)expected=checksum;if(expected!==checksum)throw Error('SIMD benchmark checksum');if(b>=3)raw[k].push(elapsed);}
 for(const [engine] of modes)console.log(JSON.stringify({engine,task:t.id,n,reps,checksum:expected,raw:raw[engine]}));
}}
