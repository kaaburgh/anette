// E005a: exact affine certificates over bounded signed i32 input rectangles.
const MIN=-2147483648,MAX=2147483647;
const LIMIT=10n**30n;
export class Rejected extends Error{constructor(code,message){super(message);this.code=code;}}
const fail=(code,message)=>{throw new Rejected(code,message);};
function shape(x,keys,code='format'){if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).sort().join(',')!==keys.slice().sort().join(','))fail(code,'unexpected object shape');}
const i32=x=>{if(!Number.isInteger(x)||x<MIN||x>MAX)fail('range','expected signed i32');return x;};
function interval(x){if(!Array.isArray(x)||x.length!==2)fail('contract','expected interval');const a=i32(x[0]),b=i32(x[1]);if(a>b)fail('contract','empty interval');return [a,b];}
function parseForm(x,n){if(!Array.isArray(x)||x.length!==n+1)fail('certificate','wrong affine dimension');return x.map(s=>{if(typeof s!=='string'||s.length>32||! /^(?:0|-?[1-9][0-9]*)$/.test(s))fail('certificate','noncanonical coefficient');return bounded(BigInt(s));});}
function bounded(x){if(x<=-LIMIT||x>=LIMIT)fail('resource','affine coefficient budget');return x;}
const encode=f=>f.map(String);
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const plus=(a,b)=>a.map((v,i)=>bounded(v+b[i]));
const scale=(a,k)=>a.map(v=>bounded(v*k));
const constant=(v,n)=>[v,...Array(n).fill(0n)];
function bounds(f,inputs){let lo=f[0],hi=f[0];for(let i=0;i<inputs.length;i++){const a=f[i+1]*BigInt(inputs[i][0]),b=f[i+1]*BigInt(inputs[i][1]);lo+=a<b?a:b;hi+=a>b?a:b;}return [lo,hi];}
function inside(f,inputs,range,code){const [lo,hi]=bounds(f,inputs);if(lo<BigInt(range[0])||hi>BigInt(range[1]))fail(code,'affine range ['+lo+','+hi+'] exceeds ['+range+']');}
export function readContract(iface,contract){
 shape(iface,['params','result'],'interface');if(iface.result!=='i32'||!Number.isInteger(iface.params)||iface.params<0||iface.params>8)fail('interface','expected i32 signature');
 shape(contract,['inputs','affine','output'],'contract');if(!Array.isArray(contract.inputs)||contract.inputs.length!==iface.params)fail('contract','wrong input dimension');
 const inputs=contract.inputs.map(interval),output=interval(contract.output),affine=parseForm(contract.affine,iface.params);
 inside(affine,inputs,output,'contract');
 return {inputs,output,affine};
}
// Dependencies are trusted declarations from the immutable graph, not candidate-supplied contracts.
function analyze(fields,deps,certificate){
 const spec=readContract(fields.interface,fields.contract),n=spec.inputs.length,program=fields.implementation;
 shape(program,['ops','result'],'program');if(!Array.isArray(program.ops)||program.ops.length>128)fail('resource','operation budget');
 if(certificate!==undefined&&(!Array.isArray(certificate)||certificate.length!==program.ops.length))fail('certificate','wrong certificate length');
 const regs=Array.from({length:n},(_,i)=>[0n,...Array.from({length:n},(_,j)=>i===j?1n:0n)]),used=new Set(),witness=[];
 const reg=i=>{if(!Number.isInteger(i)||i<0||i>=regs.length)fail('register','invalid or forward register reference');return regs[i];};
 const args=(xs,len)=>{if(!Array.isArray(xs)||xs.length!==len)fail('arity','wrong operation arity');return xs.map(reg);};
 for(const op of program.ops){
  let f;switch(op?.op){
   case 'const':shape(op,['op','value'],'program');f=constant(BigInt(i32(op.value)),n);break;
   case 'add':case 'sub':{shape(op,['op','args'],'program');const [a,b]=args(op.args,2);f=plus(a,op.op==='add'?b:scale(b,-1n));break;}
   case 'scale':shape(op,['op','arg','factor'],'program');f=scale(reg(op.arg),BigInt(i32(op.factor)));break;
   case 'call':{
    shape(op,['op','callee','args'],'program');const dep=deps.get(op.callee);if(!dep)fail('dependency','undeclared call '+String(op.callee));
    const callee=readContract(dep.interface,dep.contract),actual=args(op.args,callee.inputs.length);used.add(op.callee);
    actual.forEach((v,i)=>inside(v,spec.inputs,callee.inputs[i],'precondition'));
    f=constant(callee.affine[0],n);for(let i=0;i<actual.length;i++)f=plus(f,scale(actual[i],callee.affine[i+1]));break;
   }
   default:fail('operation','unknown operation');
  }
  inside(f,spec.inputs,[MIN,MAX],'overflow');
  if(certificate!==undefined&&!same(f,parseForm(certificate[witness.length],n)))fail('certificate','incorrect witness at operation '+witness.length);
  witness.push(encode(f));regs.push(f);
 }
 if(used.size!==deps.size)fail('dependency','declared but unused dependency');
 const result=reg(program.result);if(!same(result,spec.affine))fail('postcondition','result does not match exact affine relation');inside(result,spec.inputs,spec.output,'postcondition');
 return witness;
}
export function verifyCertificate(fields,deps,certificate){if(certificate===undefined)fail('certificate','missing certificate');analyze(fields,deps,certificate);return true;}
export function deriveCertificate(fields,deps){return analyze(fields,deps,undefined);}
export function checkedInputs(iface,contract,args){const s=readContract(iface,contract);if(!Array.isArray(args)||args.length!==s.inputs.length)fail('arity','incorrect argument count');return args.map((x,i)=>{i32(x);if(x<s.inputs[i][0]||x>s.inputs[i][1])fail('precondition','input outside contract');return x;});}
// Executable reference for the same tiny language. Independent concrete evaluation;
// it never computes the affine certificate or uses the contract to invent the result.
export function execute(read,id,args,{fuel=100000,maxDepth=128}={}){
 function call(id,args,depth){if(depth>maxDepth||--fuel<0)fail('resource','execution budget');const f=read(id),regs=checkedInputs(f.interface,f.contract,args).map(BigInt),p=f.implementation;
  for(const op of p.ops){if(--fuel<0)fail('resource','execution budget');let v;
   switch(op.op){case 'const':v=BigInt(op.value);break;case 'add':v=regs[op.args[0]]+regs[op.args[1]];break;case 'sub':v=regs[op.args[0]]-regs[op.args[1]];break;case 'scale':v=regs[op.arg]*BigInt(op.factor);break;case 'call':v=call(op.callee,op.args.map(i=>Number(regs[i])),depth+1);break;default:fail('operation','unknown operation');}
   if(v<BigInt(MIN)||v>BigInt(MAX))fail('overflow','checked operation overflow');regs.push(v);
  }return regs[p.result];
 }return Number(call(id,args,1));
}
