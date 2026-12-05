// Contract-sensitive optimized artifact identity. Excludes implementation and proof
// witness; all semantic evidence and staged executable obligations still gate edits.
import {createHash} from 'node:crypto';
import {FUSED_BACKEND,eligibleFused,prepareFusedNode} from '../e007j/fused.mjs';
function canonical(x){
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
 if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
 return JSON.stringify(x);
}
export function optimizationKey(node,read){
 if(!eligibleFused(node))throw Error('unsupported optimization');
 // Only named primitive sequences are eligible, and verifyFlow checks the actual
 // stage bindings. The requirements are fixed in the enclosing durable policy.
 const stages=node.implementation.stages.map(id=>{const d=read(id);return {interface:d.interface,contract:d.contract};});
 return createHash('sha256').update(FUSED_BACKEND+'\0'+canonical({interface:node.interface,contract:node.contract,stages,tests:node.tests,target:'wasm32-simd128',semantics:'affine-bounded-slice-rewrite-flow-v3'})).digest('hex');
}
export function prepareOptimized(ids,read,{load,put}){
 const entries=[],runtime=new Map();
 for(const id of ids){
  const n=read(id);if(!eligibleFused(n))continue;
  const key=optimizationKey(n,read),existing=load?.(id,key),kernel=prepareFusedNode(n,read,existing?.bytes);
  const ref=load?existing.ref:put(key,kernel.artifact());
  entries.push({id,key,ref});runtime.set(id,{key,ref,run:kernel.run});
 }
 return {entries,runtime};
}
