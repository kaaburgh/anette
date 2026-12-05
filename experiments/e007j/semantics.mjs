// Typed, bounded memory pilot. Exact finite primitive contracts, not a general SMT prover.
import {CAP,verify,interpret,emit} from '../e007f/slice.mjs';
import {checkTranslation} from '../e007f/translation.mjs';
import {verifyPipeline,emitPipeline,checkPipeline} from '../e007f/pipeline.mjs';
import {recognize,emitSimd,checkSimd} from '../e007f/simd.mjs';
import {Rejected} from '../e005/proof.mjs';
export const TYPED_BACKEND='wasm-typed-components-v3',MAX_MEMORY_COMPONENTS=64;
export const REDUCE=Object.freeze({kind:'slice-reduce',input:'readonly-i32-slice',parameter:'i32',result:'i32'});
export const MAP=Object.freeze({kind:'slice-map',input:'readonly-i32-slice',parameter:'i32',result:'owned-i32-slice'});
export const CERT=Object.freeze(['slice-normal-form-v1']);
export const FLOW_CERT=Object.freeze(['slice-flow-v1']);
export const FLOW_MAX=8,MAX_REWRITES=64;
export const i32=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
const fail=(code,msg)=>{throw new Rejected(code,msg);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function exact(x,y){return x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===Object.keys(y).sort().join(',')&&Object.keys(y).every(k=>x[k]===y[k]);}
export function isSlice(iface){return ['slice-reduce','slice-map','slice-flow'].includes(iface?.kind);}
const reductions=new Map([
 ['sum',{init:0,step:['add','acc','item']}],
 ['count-gt',{init:0,step:['if',['gt_s','item','param'],['add','acc',1],'acc']}],
 ['max',{init:-2147483648,step:['if',['gt_s','item','acc'],'item','acc']}],
 ['hash',{init:0,step:['add',['mul',['xor','acc','item'],16777619],'param']}],
 ['energy-lt-u',{init:0,step:['if',['lt_u','item','param'],['add','acc',['mul','item','item']],'acc']}],
 ['weighted-sum',{init:0,step:['add','acc',['mul','item',['add','idx','param']]]}]
]);
const maps=new Map([
 ['add-param',{keep:['eq',0,0],value:['add','item','param']}],
 ['filter-gt',{keep:['gt_s','item','param'],value:'item'}],
 ['filter-square-lt-u',{keep:['lt_u','item','param'],value:['mul','item','item']}]
]);
function checkProgram(iface,p,code='slice_type'){
 try{if(iface.kind==='slice-reduce')verify(p);else verifyPipeline(p);}catch(e){fail(code,String(e.message));}
}
function reference(iface,contract){
 if(!['slice-reduce','slice-map'].includes(iface?.kind)||!exact(iface,iface.kind==='slice-reduce'?REDUCE:MAP))fail('interface','invalid typed slice interface');
 if(!contract||Object.getPrototypeOf(contract)!==Object.prototype||contract.maxLength!==CAP)fail('contract','expected bounded slice contract');
 const keys=Object.keys(contract).sort().join(',');
 if(keys==='maxLength,reference'){checkProgram(iface,contract.reference,'contract');return contract.reference;}
 if(keys!=='maxLength,primitive')fail('contract','expected primitive or reference expression');
 const p=(iface.kind==='slice-reduce'?reductions:maps).get(contract.primitive);if(!p)fail('contract','unknown slice primitive');return p;
}
const commutative=new Set(['add','mul','and','or','xor','eq','ne']);
// Only total wrapping i32 expressions; no side effects, traps, floating point or unbounded loops.
function normal(x){
 if(!Array.isArray(x))return x;
 const [op,...raw]=x,args=raw.map(normal);
 if(op==='if'){if(same(args[1],args[2]))return args[1];return [op,...args];}
 let [a,b]=args;
 if(op==='gt_s'||op==='gt_u')return normal([op==='gt_s'?'lt_s':'lt_u',b,a]);
 if(op==='add'||op==='or'||op==='xor'){if(a===0)return b;if(b===0)return a;}
 if(op==='sub'){if(b===0)return a;if(same(a,b))return 0;}
 if(op==='mul'){if(a===0||b===0)return 0;if(a===1)return b;if(b===1)return a;}
 if(op==='and'){if(a===0||b===0)return 0;if(a===-1)return b;if(b===-1)return a;}
 if((op==='shl'||op==='shr_u')&&b===0)return a;
 if(op==='xor'&&same(a,b))return 0;
 if(commutative.has(op)&&JSON.stringify(a)>JSON.stringify(b))[a,b]=[b,a];
 return [op,a,b];
}
const associative=new Set(['add','mul','and','or','xor']);
const bin=(x,op)=>Array.isArray(x)&&x.length===3&&x[0]===op;
const sumOp=x=>Array.isArray(x)&&x.length===3&&['add','sub'].includes(x[0]);
// A finite checked equality calculus over total i32 bitvector expressions.
// Each step is directed and locally checked; no search, solver or arbitrary proof code.
function rewrite(x,rule){
 if(rule==='normalize')return normal(x);
 if(!Array.isArray(x))fail('certificate','rewrite requires an operation');
 const [op,a,b,c]=x;
 switch(rule){
 case 'commute':if(commutative.has(op))return [op,b,a];break;
 case 'associate-left':if(associative.has(op)&&bin(b,op))return [op,[op,a,b[1]],b[2]];break;
 case 'associate-right':if(associative.has(op)&&bin(a,op))return [op,a[1],[op,a[2],b]];break;
 case 'distribute-left':if(op==='mul'&&sumOp(b))return [b[0],['mul',a,b[1]],['mul',a,b[2]]];break;
 case 'distribute-right':if(op==='mul'&&sumOp(a))return [a[0],['mul',a[1],b],['mul',a[2],b]];break;
 case 'factor-left':if(sumOp(x)&&bin(a,'mul')&&bin(b,'mul')&&same(a[1],b[1]))return ['mul',a[1],[op,a[2],b[2]]];break;
 case 'factor-right':if(sumOp(x)&&bin(a,'mul')&&bin(b,'mul')&&same(a[2],b[2]))return ['mul',[op,a[1],b[1]],a[2]];break;
 case 'sub-to-add':if(op==='sub')return ['add',a,['mul',-1,b]];break;
 case 'add-to-sub':if(op==='add'&&bin(b,'mul')&&b[1]===-1)return ['sub',a,b[2]];break;
 case 'if-swap-eq':if(op==='if'&&Array.isArray(a)&&['eq','ne'].includes(a[0]))return ['if',[a[0]==='eq'?'ne':'eq',a[1],a[2]],c,b];break;
 }
 fail('certificate','rewrite precondition failed: '+String(rule));
}
function atPath(x,path,rule,i=0){
 if(i===path.length)return rewrite(x,rule);
 const k=path[i];if(!Array.isArray(x)||!Number.isInteger(k)||k<1||k>=x.length)fail('certificate','invalid rewrite path');
 const out=x.slice();out[k]=atPath(x[k],path,rule,i+1);return out;
}
function applyProof(iface,program,certificate){
 if(same(certificate,CERT))return program;
 if(!Array.isArray(certificate)||certificate.length!==2||certificate[0]!=='slice-rewrite-v1'||!Array.isArray(certificate[1])||certificate[1].length<1||certificate[1].length>MAX_REWRITES)fail('certificate','expected normal form or bounded rewrite certificate');
 let p=program;const fields=iface.kind==='slice-reduce'?['step']:['keep','value'];
 for(const step of certificate[1]){
  if(!step||Object.getPrototypeOf(step)!==Object.prototype||Object.keys(step).sort().join(',')!=='field,path,rule'||!fields.includes(step.field)||!Array.isArray(step.path)||step.path.length>32||typeof step.rule!=='string')fail('certificate','invalid rewrite step');
  p={...p,[step.field]:atPath(p[step.field],step.path,step.rule)};checkProgram(iface,p,'certificate');
 }
 return p;
}
function stable(x){
 if(Array.isArray(x))return '['+x.map(stable).join(',')+']';
 if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';
 return JSON.stringify(x);
}
export function verifyFlow(fields,deps,certificate){
 const {interface:iface,contract,implementation:p}=fields;
 if(!iface||!['i32','owned-i32-slice'].includes(iface.result)||!exact(iface,{kind:'slice-flow',input:'readonly-i32-slice',parameter:'i32',result:iface.result}))fail('interface','invalid slice flow interface');
 if(!contract||Object.getPrototypeOf(contract)!==Object.prototype||contract.maxLength!==CAP)fail('contract','invalid bounded flow contract');
 const keys=Object.keys(contract).sort().join(','),named=keys==='maxLength,primitives',spec=named?contract.primitives:contract.contracts;
 if((!named&&keys!=='contracts,maxLength')||!Array.isArray(spec)||spec.length<1||spec.length>FLOW_MAX)fail('contract','invalid bounded flow contract');
 if(!p||Object.getPrototypeOf(p)!==Object.prototype||Object.keys(p).join(',')!=='stages'||!Array.isArray(p.stages)||p.stages.length!==spec.length)fail('format','expected ordered flow stages');
 if(!same(certificate,FLOW_CERT))fail('certificate','expected slice-flow-v1 certificate');
 const used=new Set();
 for(let i=0;i<p.stages.length;i++){
  const id=p.stages[i],dep=deps.get(id);if(typeof id!=='string'||!dep)fail('dependency','undeclared flow stage');
  used.add(id);reference(dep.interface,dep.contract); // leaf contracts only, no recursive flows
  if(named){if(typeof spec[i]!=='string'||dep.contract.primitive!==spec[i])fail('postcondition','flow primitive order mismatch');}
  else{
   const expected=spec[i];if(!expected||Object.getPrototypeOf(expected)!==Object.prototype||Object.keys(expected).sort().join(',')!=='contract,interface')fail('contract','invalid stage contract');
   reference(expected.interface,expected.contract);
   if(stable(expected)!==stable({interface:dep.interface,contract:dep.contract}))fail('postcondition','flow stage contract mismatch');
  }
  const expected=i===p.stages.length-1?iface.result:'owned-i32-slice';
  if(dep.interface.result!==expected)fail('type','flow stage result incompatible');
 }
 if(used.size!==deps.size)fail('dependency','unused flow dependency');
 return true;
}
export function verifySlice(fields,deps,certificate){
 if(fields.interface?.kind==='slice-flow')return verifyFlow(fields,deps,certificate);
 const {interface:iface,contract,implementation:p}=fields,ref=reference(iface,contract);
 if(deps.size)fail('dependency','slice leaf may not declare calls');
 checkProgram(iface,p);
 const proved=applyProof(iface,p,certificate);
 const ok=iface.kind==='slice-reduce'?proved.init===ref.init&&same(normal(proved.step),normal(ref.step)):same(normal(proved.keep),normal(ref.keep))&&same(normal(proved.value),normal(ref.value));
 if(!ok)fail('postcondition','implementation is not equivalent to the declared specification under supported rewrite rules');
 return true;
}
export function deriveSlice(fields,deps){const cert=fields.interface.kind==='slice-flow'?FLOW_CERT:CERT;verifySlice(fields,deps,cert);return [...cert];}
export function sliceArgs(args){
 if(!Array.isArray(args)||args.length!==2||!Array.isArray(args[0])||args[0].length>CAP||!i32(args[1]))fail('precondition','expected bounded i32 array and i32 parameter');
 const input=args[0],a=new Int32Array(input.length);for(let i=0;i<input.length;i++){if(!Object.hasOwn(input,i)||!i32(input[i]))fail('precondition','invalid i32 slice element');a[i]=input[i];}
 return [a,args[1]];
}
export function validSliceResult(iface,value){
 if(iface.result==='i32')return i32(value);
 if(!Array.isArray(value)||value.length>CAP)return false;
 for(let i=0;i<value.length;i++)if(!Object.hasOwn(value,i)||!i32(value[i]))return false;return true;
}
export function sameSliceResult(iface,a,b){return validSliceResult(iface,a)&&validSliceResult(iface,b)&&(iface.result==='i32'?a===b:same(a,b));}
// Independent concrete map interpreter. All arithmetic exactly modulo 2^32 via BigInt.
function evaluate(x,env){
 if(typeof x==='number')return BigInt(x);
 if(typeof x==='string')return env[x];
 const [op,a,b,c]=x;if(op==='if')return evaluate(a,env)?evaluate(b,env):evaluate(c,env);
 const l=evaluate(a,env),r=evaluate(b,env),wrap=v=>BigInt.asIntN(32,v),u=v=>BigInt.asUintN(32,v);
 switch(op){
 case 'add':return wrap(l+r);case 'sub':return wrap(l-r);case 'mul':return wrap(l*r);case 'and':return wrap(l&r);case 'or':return wrap(l|r);case 'xor':return wrap(l^r);
 case 'shl':return wrap(l<<(r&31n));case 'shr_u':return wrap(u(l)>>(r&31n));
 case 'eq':return l===r;case 'ne':return l!==r;case 'lt_s':return l<r;case 'gt_s':return l>r;case 'lt_u':return u(l)<u(r);case 'gt_u':return u(l)>u(r);
 default:throw Error('unknown expression');
 }
}
export function interpretSlice(node,args,read){
 if(node.interface.kind==='slice-flow'){
  const [a,p]=sliceArgs(args);let value=Array.from(a);for(const id of node.implementation.stages)value=interpretSlice(read(id),[value,p]);return value;
 }
 const [a,p]=sliceArgs(args);
 if(node.interface.kind==='slice-reduce')return interpret(node.implementation,a,p);
 const out=[];for(let i=0;i<a.length;i++){const env={idx:BigInt(i),item:BigInt(a[i]),param:BigInt(p)};if(evaluate(node.implementation.keep,env))out.push(Number(evaluate(node.implementation.value,env)));}return out;
}
function strategy(node){
 if(node.interface.kind==='slice-map')return {emit:emitPipeline,check:checkPipeline};
 return recognize(node.implementation)?{emit:emitSimd,check:checkSimd}:{emit,check:checkTranslation};
}
export function emitSlice(node){return Buffer.from(strategy(node).emit(node.implementation));}
export function checkSlice(bytes,node){strategy(node).check(bytes,node.implementation);return true;}
// Trusted synchronous embedding API. Typed input is borrowed only for the duration
// of one call; shared backing memory is rejected, and output is always owned.
const LITTLE_ENDIAN=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
export function validateBorrowed(input,param){
 if(!(input instanceof Int32Array)||!(input.buffer instanceof ArrayBuffer)||input.length>CAP||!i32(param))fail('precondition','expected non-shared bounded Int32Array and i32 parameter');
 // Detached buffers must not masquerade as an empty slice.
 try{new Uint8Array(input.buffer,0,0);}catch{fail('precondition','detached input buffer');}
 return [input,param];
}
function exportResult(value){return value instanceof Int32Array?Array.from(value):value;}
export function instantiateSlice(node,mod){
 const instance=new WebAssembly.Instance(mod),memory=instance.exports.memory,view=new DataView(memory.buffer),map=node.interface.kind==='slice-map';
 const inputView=new Int32Array(memory.buffer,0,CAP),outputView=map?new Int32Array(memory.buffer,CAP*4,CAP):null;
 const prepared=(input,param)=>{
  // Internal callers pass already validated, non-shared i32 slices. No guest memory
  // is exposed and no callback executes while the guest owns its scratch regions.
  if(LITTLE_ENDIAN)inputView.set(input);else for(let i=0;i<input.length;i++)view.setInt32(i*4,input[i],true);
  const out=instance.exports.run(input.length,param);
  if(!map)return out;
  if(out<0||out>input.length)fail('runtime','invalid output prefix length');
  return LITTLE_ENDIAN?outputView.slice(0,out):Int32Array.from({length:out},(_,i)=>view.getInt32(CAP*4+4*i,true));
 };
 const fn=(input,param)=>exportResult(prepared(...sliceArgs([input,param])));
 return Object.freeze({fn,prepared});
}

// Tiny executable orchestration plan, not native/Wasm code. Exact byte decoder checks
// the declared ordered stages; linked functions are already verified leaf executables.
export function emitFlow(node){
 const stages=node.implementation.stages,parts=[Buffer.from([65,78,70,76,1,stages.length])];
 for(const id of stages){const b=Buffer.from(id,'utf8');if(b.length<1||b.length>128)throw Error('flow symbol budget');parts.push(Buffer.from([b.length]),b);}
 return Buffer.concat(parts);
}
export function checkFlow(bytes,node,read){
 const b=Buffer.from(bytes),stages=node.implementation.stages;
 if(b.length<6||!b.subarray(0,5).equals(Buffer.from([65,78,70,76,1]))||b[5]!==stages.length||stages.length>FLOW_MAX)throw Error('flow translation: header');
 let offset=6;const decoded=[];
 for(const id of stages){
  if(offset>=b.length)throw Error('flow translation: truncated stage');const n=b[offset++];
  if(n<1||n>128||offset+n>b.length)throw Error('flow translation: stage length');
  const actual=new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(offset,offset+n));offset+=n;
  if(actual!==id)throw Error('flow translation: wrong stage');decoded.push(actual);
 }
 if(offset!==b.length)throw Error('flow translation: trailing bytes');
 const deps=new Map(node.dependencies.map(d=>[d.id,read(d.id)]));verifyFlow(node,deps,FLOW_CERT);
 return Object.freeze(decoded);
}
export function instantiateFlow(node,plan,children){
 const prepared=(input,param)=>{
  let value=input;
  for(const id of plan){const child=children.get(id);if(!child?.prepared)throw Error('missing typed flow link');value=child.prepared(value,param);}
  return value;
 };
 const fn=(input,param)=>exportResult(prepared(...sliceArgs([input,param])));
 return Object.freeze({fn,prepared});
}
