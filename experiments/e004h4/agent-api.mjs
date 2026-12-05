// Trusted local agent-facing protocol; not a network/authentication boundary.
import {createHash,randomUUID} from 'node:crypto';
import {MerkleProject} from '../e006d/merkle-project.mjs';
import {Conflict} from '../e006/durable.mjs';
import {Rejected} from '../e005/proof.mjs';
const validId=s=>typeof s==='string'&&/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(s);
const own=(x,k)=>Object.hasOwn(x,k);
function stable(x){
 if(x===null||typeof x==='string'||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)))return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(stable).join(',')+']';
 if(x&&Object.getPrototypeOf(x)===Object.prototype)return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';
 throw Error('non-JSON context');
}
function shape(x,required,optional=[]){if(!x||Object.getPrototypeOf(x)!==Object.prototype||required.some(k=>!own(x,k))||Object.keys(x).some(k=>!required.includes(k)&&!optional.includes(k)))throw Error('invalid parameters');}
function generation(g){if(!Number.isSafeInteger(g)||g<1)throw Error('invalid generation');return g;}
function symbol(id){if(!validId(id))throw Error('invalid symbol');return id;}
export function contextPackage(project,pin,id){
 const ownNode=project.inspect(pin,id).node;
 const dependencies=ownNode.dependencies.map(d=>{const n=project.inspect(pin,d.id).node;return {id:n.id,interface:n.interface,contract:n.contract,assumption:d.assumption};});
 // Snapshot/generation is outside the payload, so unrelated edits do not invalidate its content identity.
 const typed=['slice-reduce','slice-map','slice-flow'].includes(ownNode.interface.kind);
 const payload={schema:typed?'anette-slice-context-v1':'anette-affine-context-v1',policy:typed?'implementation-only; bounded readonly i32 input; owned output prefix or i32 result; wrapping arithmetic; exact primitive or reference-expression contract; certificate ["slice-normal-form-v1"] or ["slice-rewrite-v1",steps] for leaves, ["slice-flow-v1"] for ordered composition; independent tests required':'implementation-only; exact affine i32 contract; declared pure calls; independent tests required',target:{id:ownNode.id,interface:ownNode.interface,contract:ownNode.contract,implementation:ownNode.implementation,tests:ownNode.tests},dependencies};
 const serialized=stable(payload),digest=createHash('sha256').update(serialized).digest('hex');
 return {generation:pin.generation,snapshot:pin.snapshot,digest,payload,bytes:Buffer.byteLength(serialized)};
}
export class AgentSession{
 #project;#pending=new Map();#allowPublish;#closed=false;
 constructor(project,{allowPublish=false,maxCandidates=32}={}){
  if(!(project instanceof MerkleProject))throw Error('trusted MerkleProject required');
  if(!Number.isInteger(maxCandidates)||maxCandidates<1||maxCandidates>128)throw Error('invalid candidate limit');
  this.#project=project;this.#allowPublish=allowPublish===true;this.maxCandidates=maxCandidates;Object.freeze(this);
 }
 #ensureOpen(){if(this.#closed)throw new Rejected('closed','agent session closed');}
 #withPin(params,fn){const pin=this.#project.pin(own(params,'generation')?generation(params.generation):this.#project.head());try{return fn(pin);}finally{this.#project.releasePin(pin);}}
 close(){if(this.#closed)return;this.#closed=true;for(const c of this.#pending.values()){try{this.#project.discardCandidate(c);}catch{}}this.#pending.clear();}
 #candidate(token){if(typeof token!=='string'||!this.#pending.has(token))throw Error('unknown proposal');return this.#pending.get(token);}
 // Trusted embedding host may explicitly approve, even when the agent protocol cannot publish.
 publishApproved(token,expectedGeneration){
  this.#ensureOpen();const c=this.#candidate(token);generation(expectedGeneration);
  if(c.baseGeneration!==expectedGeneration)throw new Conflict(expectedGeneration,this.#project.head());
  const r=this.#project.publish(c);this.#pending.delete(token);return r;
 }
 #dispatch(method,params){
  switch(method){
   case 'head':{shape(params,[]);return this.#withPin(params,pin=>({generation:pin.generation,root:pin.root,snapshot:pin.snapshot}));}
   case 'search':{shape(params,[],['generation','prefix','limit','after']);return this.#withPin(params,pin=>({generation:pin.generation,...this.#project.listSymbols(pin,params.prefix??'',params.limit??50,params.after??'')}));}
   case 'inspect':{shape(params,['symbol'],['generation']);return this.#withPin(params,pin=>({generation:pin.generation,snapshot:pin.snapshot,...this.#project.inspect(pin,symbol(params.symbol))}));}
   case 'context':{shape(params,['symbol'],['generation']);return this.#withPin(params,pin=>contextPackage(this.#project,pin,symbol(params.symbol)));}
   case 'run':{shape(params,['symbol','args'],['generation']);if(!Array.isArray(params.args)||params.args.length>8)throw Error('invalid arguments');return this.#withPin(params,pin=>({generation:pin.generation,value:this.#project.run(pin,symbol(params.symbol),params.args)}));}
   case 'propose':{
    shape(params,['baseGeneration','edits']);const base=generation(params.baseGeneration),head=this.#project.head();
    if(base!==head)throw new Conflict(base,head);
    if(this.#pending.size>=this.maxCandidates)throw Error('proposal limit; discard previous proposal');
    if(!Array.isArray(params.edits)||params.edits.length<1||params.edits.length>16)throw Error('invalid edit count');
    for(const e of params.edits){shape(e,['id','implementation','certificate']);symbol(e.id);}
    const c=this.#withPin({generation:base},pin=>this.#project.stage(pin,params.edits));
    try{const token=randomUUID(),details=this.#project.proposalDetails(c);this.#pending.set(token,c);return {proposal:token,status:'verified_and_tested',baseGeneration:base,root:c.root,snapshot:c.snapshot,...details};}catch(e){this.#project.discardCandidate(c);throw e;}
   }
   case 'discard':{shape(params,['proposal']);this.#project.discardCandidate(this.#candidate(params.proposal));this.#pending.delete(params.proposal);return {discarded:true};}
   case 'publish':{shape(params,['proposal','expectedGeneration']);if(!this.#allowPublish){const e=Error('publication requires trusted operator approval');e.code='forbidden';throw e;}return this.publishApproved(params.proposal,params.expectedGeneration);}
   default:{const e=Error('unknown method');e.code='method_not_found';throw e;}
  }
 }
 dispatch(request){
  const id=request?.id;if(!(typeof id==='string'&&id.length<=128)&&!Number.isSafeInteger(id))return {id:null,error:{code:'invalid_request',message:'request id required'}};
  try{this.#ensureOpen();shape(request,['id','method','params']);if(typeof request.method!=='string')throw Error('invalid method');return {id,result:this.#dispatch(request.method,request.params)};}
  catch(e){
   if(e instanceof Conflict)return {id,error:{code:'conflict',message:e.message,expected:e.expected,actual:e.actual}};
   if(e instanceof Rejected)return {id,error:{code:e.code,message:e.message.slice(0,2000)}};
   return {id,error:{code:typeof e.code==='string'&&['forbidden','method_not_found'].includes(e.code)?e.code:'invalid_or_failed',message:String(e.message||'operation failed').slice(0,2000)}};
  }
 }
}
