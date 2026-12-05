import fs from 'node:fs';import {tasks,data} from './tasks.mjs';
const [binary,engine]=process.argv.slice(2);
const mod=new WebAssembly.Module(fs.readFileSync(binary));if(WebAssembly.Module.imports(mod).length)throw Error('unexpected imports in Rust baseline');
const instance=new WebAssembly.Instance(mod),{run,input_ptr,memory}=instance.exports;
const ptr=input_ptr()>>>0;if(ptr+65536*4>memory.buffer.byteLength)throw Error('input buffer outside linear memory');
for(const n of [256,4096,65536]){
 const a=data(n,123),reps=Math.max(1,Math.floor(4194304/n));const view=new DataView(memory.buffer);
 for(let i=0;i<n;i++)view.setInt32(ptr+i*4,a[i],true);
 for(let kind=0;kind<tasks.length;kind++){
  const t=tasks[kind];for(const p of [-2147483648,-1,0,1,2147483647])if(run(n,p,kind)!==t.oracle(a,p))throw Error('Rust Wasm oracle mismatch '+t.id);
  const raw=[];let result=0;
  for(let b=0;b<10;b++){const start=performance.now();let checksum=0;for(let j=0;j<reps;j++){const p=(Math.imul(j,1664525)+1013904223)|0;checksum=(checksum+run(n,p,kind))|0;}const elapsed=(performance.now()-start)*1e6/(n*reps);if(b>=3){raw.push(elapsed);result=checksum;}}
  console.log(JSON.stringify({engine,task:t.id,n,reps,checksum:result,raw}));
 }
}
