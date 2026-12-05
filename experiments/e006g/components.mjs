// Trusted internal backend. Exact per-component translation and immutable linking.
// Callers import actual Wasm functions from the same revision, never mutable dispatch.
import {emitComponent} from '../e007/wasm.mjs';
import {checkComponent} from '../e007/translation.mjs';
import {isSlice,emitSlice,checkSlice,instantiateSlice,sameSliceResult,emitFlow,checkFlow,instantiateFlow,validateBorrowed} from '../e007j/semantics.mjs';
import {createArena,emitShared,checkShared,instantiateSharedLeaf,instantiateSharedFlow} from '../e007j/shared.mjs';
import {checkedInputs} from '../e005/proof.mjs';
import {createHash} from 'node:crypto';
export const BACKEND='wasm-import-component-v1';
const digest=b=>createHash('sha256').update(b).digest('hex');
const MAX_COST=100000,MAX_DEPTH=128;
function build(a,lo,hi){if(hi-lo===1)return a[lo];const m=(lo+hi)>>1;return Object.freeze([build(a,lo,m),build(a,m,hi)]);}
function get(t,i,lo,hi){while(hi-lo>1){const m=(lo+hi)>>1;if(i<m){t=t[0];hi=m;}else{t=t[1];lo=m;}}return t;}
function set(t,i,v,lo,hi){if(hi-lo===1)return v;const m=(lo+hi)>>1;return Object.freeze(i<m?[set(t[0],i,v,lo,m),t[1]]:[t[0],set(t[1],i,v,m,hi)]);}
function checkedModule(bytes,node,read,arena){if(node.interface.kind==='slice-flow')return checkFlow(bytes,node,read);if(isSlice(node.interface)){if(arena)checkShared(bytes,node);else checkSlice(bytes,node);}else checkComponent(bytes,node,read);if(!WebAssembly.validate(bytes))throw Error('component engine validation failed');return new WebAssembly.Module(bytes);}
function instantiate(node,mod,children,arena){
 if(isSlice(node.interface)){
  if(node.interface.kind!=='slice-flow'&&children.size)throw Error('slice leaf cannot call');const {fn,prepared,resident}=arena?(node.interface.kind==='slice-flow'?instantiateSharedFlow(node,mod,children,arena):instantiateSharedLeaf(node,mod,arena)):(node.interface.kind==='slice-flow'?instantiateFlow(node,mod,children):instantiateSlice(node,mod));
  for(const t of node.tests)if(!sameSliceResult(node.interface,fn(...t.args),t.expected))throw Error('slice executable test failed: '+node.id);
  return {fn,prepared,resident,cost:0,depth:1};
 }
 let cost=1+node.implementation.ops.length,depth=1;
 for(const op of node.implementation.ops)if(op.op==='call'){
  const c=children.get(op.callee);if(!c)throw Error('missing linked dependency');
  cost+=c.cost;depth=Math.max(depth,1+c.depth);
  if(cost>MAX_COST||depth>MAX_DEPTH)throw Error('component resource budget exceeded');
 }
 const deps=Object.create(null);for(const [id,c] of children)deps[id]=c.fn;
 const fn=new WebAssembly.Instance(mod,{deps}).exports.run;
 for(const t of node.tests){const args=checkedInputs(node.interface,node.contract,t.args);if(fn(...args)!==t.expected)throw Error('component executable test failed: '+node.id);}
 return {fn,cost,depth};
}
// All inputs are internal verified graph records. load/put bind immutable object identity.
export function prepareComponents({ids,index,read,base=null,affected=ids,load,put,shared=false,arena}){
 if(shared){if(!arena)arena=createArena();}else if(arena)throw Error('arena policy mismatch');
 const dirty=new Set(affected),done=new Map(),active=new Set(),artifacts=new Map();
 let compiled=0,linked=0,tested=0;
 const prior=id=>{const i=index.get(id);if(i===undefined)throw Error('unknown component');return base?get(base,i,0,ids.length):null;};
 function visit(id){
  if(done.has(id))return done.get(id);
  if(base&&!dirty.has(id))return prior(id);
  if(active.has(id)||active.size>=MAX_DEPTH)throw Error('component call depth/cycle');
  active.add(id);
  const rec=read(id),node=rec.node,children=new Map();
  for(const d of node.dependencies)children.set(d.id,visit(d.id));
  const readNode=id=>read(id).node;
  const old=prior(id);let mod,ref,bytes;
  if(old&&old.codegenKey===rec.keys.codegen){mod=old.mod;ref=old.ref;}
  else {
   if(load){const loaded=load(id,rec.keys.codegen);bytes=loaded.bytes;ref=loaded.ref;}
   else bytes=node.interface.kind==='slice-flow'?emitFlow(node):isSlice(node.interface)?(arena?emitShared(node):emitSlice(node)):emitComponent(node,readNode);
   mod=checkedModule(bytes,node,readNode,arena);compiled++;
   if(!load)ref=put(id,rec.keys.codegen,bytes);
   artifacts.set(id,ref);
  }
  const link=instantiate(node,mod,children,arena);linked++;tested+=node.tests.length;
  const entry=Object.freeze({...link,mod,ref,codegenKey:rec.keys.codegen,node});
  done.set(id,entry);active.delete(id);return entry;
 }
 for(const id of dirty)visit(id);
 let tree=base;
 if(base){for(const [id,entry] of done)tree=set(tree,index.get(id),entry,0,ids.length);}
 else tree=build(ids.map(id=>done.get(id)),0,ids.length);
 return {tree,artifacts,arena,stats:{compiled,linked,tested}};
}
export function runComponent(tree,index,count,id,args){
 const i=index.get(id);if(i===undefined)throw Error('unknown component');
 const entry=get(tree,i,0,count);if(isSlice(entry.node.interface)){if(!Array.isArray(args)||args.length!==2)throw Error('invalid slice arguments');return entry.fn(...args);}const xs=checkedInputs(entry.node.interface,entry.node.contract,args);
 return entry.fn(...xs);
}
export function binaryDigest(bytes){return digest(bytes);}

export function runTypedComponent(tree,index,count,id,input,param){
 const i=index.get(id);if(i===undefined)throw Error('unknown component');const entry=get(tree,i,0,count);
 if(!entry.prepared)throw Error('typed slice component required');
 return entry.prepared(...validateBorrowed(input,param));
}
