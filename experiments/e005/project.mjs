// Trusted control-plane pilot. No external evidence ingestion or authentication.
import {ReceiptAuthority,certificateDigest} from './receipts.mjs';
import {IncrementalGraph} from '../e004/incremental.mjs';
import {verifyCertificate,deriveCertificate,checkedInputs,execute,Rejected} from './proof.mjs';
import {isSlice,verifySlice,deriveSlice,interpretSlice,validSliceResult,sameSliceResult,MAX_MEMORY_COMPONENTS} from '../e007j/semantics.mjs';
const ENV=Object.freeze({irSemantics:'affine-i32-v1',compiler:'concrete-interpreter-v1',target:'signed-i32',flags:[],verifier:'affine-checker-v1',policy:'proof-and-independent-tests-v1',testEnvironment:'concrete-interpreter-v1'});
export class ProofProject{
 #graph;#ids;#deps;#proofs=new Set();#tests=new Set();#candidates=new WeakMap();#published=new WeakSet();#active=null;#generation=0;#bootstrap;#authority;#typedMemory;#maxEvidenceEntries;
 constructor(nodes,{receiptAuthority,typedMemory=false,maxEvidenceEntries}={}){
  if(maxEvidenceEntries!==undefined&&(!Number.isInteger(maxEvidenceEntries)||maxEvidenceEntries<1||maxEvidenceEntries>1000000))throw Error('invalid evidence cache limit');this.#maxEvidenceEntries=maxEvidenceEntries;
  if(typeof typedMemory!=='boolean')throw Error('invalid typed memory policy');this.#typedMemory=typedMemory;
  if(typedMemory&&nodes.filter(n=>isSlice(n.interface)).length>MAX_MEMORY_COMPONENTS)throw Error('typed memory component budget');
  if(receiptAuthority!==undefined&&!(receiptAuthority instanceof ReceiptAuthority))throw Error('trusted receipt authority required');this.#authority=receiptAuthority;
  this.#graph=new IncrementalGraph(nodes,typedMemory?{...ENV,irSemantics:'affine-bounded-slice-rewrite-flow-v3',compiler:'typed-interpreter-v3',verifier:'affine-slice-rewrite-checker-v3',policy:'typed-proof-test-v3',testEnvironment:'typed-concrete-interpreter-v3'}:ENV);this.#ids=nodes.map(n=>n.id).sort();
  this.#deps=new Map(nodes.map(n=>[n.id,n.dependencies.map(d=>{if(d.assumption!=='contract')throw Error('E005 only supports contract assumptions');return d.id;})]));
  this.#bootstrap=this.#candidate(this.#graph.initial,0,{verify:this.#ids,test:this.#ids});
 }
 get bootstrap(){return this.#bootstrap;}
 get active(){return this.#active;}
 #candidate(snapshot,baseGeneration,impact,baseSnapshot=null){const c=Object.freeze({snapshot,baseGeneration});this.#candidates.set(c,{verify:[...impact.verify],test:[...impact.test],baseSnapshot,local:{verify:new Set(),test:new Set()},proofsReady:false});return c;}
 get evidenceUsage(){return {proofs:this.#proofs.size,tests:this.#tests.size,maxEntriesPerKind:this.#maxEvidenceEntries??null};}
 #cache(kind){return kind==='verify'?this.#proofs:this.#tests;}
 #remember(c,kind,key){const local=this.#candidates.get(c).local[kind],cache=this.#cache(kind);local.add(key);cache.delete(key);cache.add(key);if(this.#maxEvidenceEntries!==undefined&&cache.size>this.#maxEvidenceEntries)cache.delete(cache.values().next().value);}
 #has(c,s,id,kind,remember=true){const d=this.#candidates.get(c),key=this.#graph.inspect(s,id).keys[kind];if(d.local[kind].has(key))return true;if(d.baseSnapshot&&this.#graph.inspect(d.baseSnapshot,id).keys[kind]===key)return true;if(!this.#cache(kind).has(key))return false;if(remember)this.#remember(c,kind,key);return true;}
 #known(c){if(!this.#candidates.has(c))throw Error('unknown candidate');return c.snapshot;}
 #revision(r){if(!this.#published.has(r))throw Error('unknown published revision');return r;}
 #read(s,id){return this.#graph.inspect(s,id).fields;}
 #dependencyFields(s,id){if(!this.#deps.has(id))throw Error('unknown component');return new Map(this.#deps.get(id).map(d=>[d,this.#read(s,d)]));}
 inspect(c,id){return this.#graph.inspect(this.#known(c),id);}
 stage(base,edits){
  this.#revision(base);
  if(!Array.isArray(edits)||edits.some(e=>!e||Object.keys(e).sort().join(',')!=='id,implementation'))throw Error('implementation edits only');
  const r=this.#graph.update(base.snapshot,edits.map(e=>({id:e.id,patch:{implementation:e.implementation}})));
  return {candidate:this.#candidate(r.snapshot,base.generation,r.impact,base.snapshot),impact:r.impact,stats:r.stats};
 }
 // Explicit trusted operation; there is no user/agent authorization layer in this pilot.
 reviseRequirements(base,edits){
  this.#revision(base);if(this.#typedMemory)throw Error('typed pilot requires fixed requirements');if(!Array.isArray(edits)||edits.some(e=>!e?.patch||Object.keys(e.patch).some(k=>!['contract','interface','tests'].includes(k))))throw Error('requirements edits only');
  const r=this.#graph.update(base.snapshot,edits);return {candidate:this.#candidate(r.snapshot,base.generation,r.impact,base.snapshot),impact:r.impact,stats:r.stats};
 }
 derive(c,id){const s=this.#known(c);const f=this.#read(s,id),d=this.#dependencyFields(s,id);return this.#typedMemory&&isSlice(f.interface)?deriveSlice(f,d):deriveCertificate(f,d);}
 verify(c,id,certificate){
  const s=this.#known(c),rec=this.#graph.inspect(s,id);
  if(this.#typedMemory&&isSlice(rec.fields.interface))verifySlice(rec.fields,this.#dependencyFields(s,id),certificate);else verifyCertificate(rec.fields,this.#dependencyFields(s,id),certificate);this.#remember(c,'verify',rec.keys.verify);return {status:'verified',key:rec.keys.verify,...(this.#authority?{receipt:this.#authority.issue('verify',rec.keys.verify,certificateDigest(certificate))}:{})};
 }
 // Restore only authenticated local cache evidence for the actual current artifact key.
 // Test receipts cannot bypass the conditional proof closure.
 restoreEvidence(c,id,kind,receipt,certificate){
  const s=this.#known(c);if(!this.#authority||!['verify','test'].includes(kind))return false;
  const key=this.#graph.inspect(s,id).keys[kind];let witness='';
  if(kind==='verify'){try{witness=certificateDigest(certificate);}catch{return false;}}
  if(!this.#authority.matches(receipt,kind,key,witness))return false;
  if(kind==='verify')this.#remember(c,'verify',key);else{this.#requireProofs(c,s);this.#remember(c,'test',key);}
  return true;
 }
 pending(c){const s=this.#known(c),d=this.#candidates.get(c);return {verify:d.proofsReady?[]:d.verify.filter(id=>!this.#has(c,s,id,'verify')),test:d.test.filter(id=>!this.#has(c,s,id,'test'))};}
 // Differential audit oracle; deliberately not used by the hot path.
 pendingFull(c){const s=this.#known(c),verify=[],test=[];for(const id of this.#ids){if(!this.#has(c,s,id,'verify',false))verify.push(id);if(!this.#has(c,s,id,'test',false))test.push(id);}return {verify,test};}
 #requireProofs(c,s){const d=this.#candidates.get(c);if(d.proofsReady)return;const missing=d.verify.filter(id=>!this.#has(c,s,id,'verify'));if(missing.length)throw Error('conditional proofs missing: '+missing.join(','));d.proofsReady=true;}
 test(c,id){
  const s=this.#known(c);this.#requireProofs(c,s);
  const r=this.#graph.inspect(s,id),tests=r.fields.tests;if(!Array.isArray(tests)||tests.length<1||tests.length>128)throw Error('trusted test set required');
  for(const t of tests){
   const typed=this.#typedMemory&&isSlice(r.fields.interface);
   if(!t||Object.keys(t).sort().join(',')!=='args,expected'||(typed?!validSliceResult(r.fields.interface,t.expected):!Number.isInteger(t.expected)||t.expected< -2147483648||t.expected>2147483647))throw Error('invalid test case');
   if(!typed)checkedInputs(r.fields.interface,r.fields.contract,t.args);
   const actual=typed?interpretSlice(r.fields,t.args,k=>this.#read(s,k)):execute(k=>this.#read(s,k),id,t.args);
   if(typed?!sameSliceResult(r.fields.interface,actual,t.expected):actual!==t.expected)return {status:'failed',counterexample:{args:t.args,expected:t.expected,actual}};
  }
  this.#remember(c,'test',r.keys.test);return {status:'passed',cases:tests.length,key:r.keys.test,...(this.#authority?{receipt:this.#authority.issue('test',r.keys.test)}:{})};
 }
 #activate(snapshot){const revision=Object.freeze({snapshot,generation:++this.#generation});this.#published.add(revision);this.#active=revision;return revision;}
 publish(c){
  const s=this.#known(c);if(c.baseGeneration!==this.#generation)throw Error('stale candidate generation');
  const p=this.pending(c);if(p.verify.length||p.test.length)throw Error('publication evidence missing: '+JSON.stringify(p));
  return this.#activate(s);
 }
 rollback(revision,expectedGeneration){this.#revision(revision);if(expectedGeneration!==this.#generation)throw Error('stale rollback generation');return this.#activate(revision.snapshot);}
 // A candidate can be exported for pre-publication lowering only after all obligations pass.
 exportReadyCandidate(c){const s=this.#known(c),pending=this.pending(c);if(pending.verify.length||pending.test.length)throw Error('publication evidence missing');return this.#graph.export(s).map(node=>({node,codegenKey:this.#graph.inspect(s,node.id).keys.codegen}));}
 inspectCandidate(c,id){
  const record=this.#graph.inspect(this.#known(c),id);
  return {node:{id,...record.fields,dependencies:this.#deps.get(id).slice().sort().map(id=>({id,assumption:'contract'}))},keys:record.keys};
 }
 inspectPublished(revision,id){
  const r=this.#revision(revision),record=this.#graph.inspect(r.snapshot,id);
  return {node:{id,...record.fields,dependencies:this.#deps.get(id).slice().sort().map(id=>({id,assumption:'contract'}))},keys:record.keys};
 }
 // Trusted backend adapter: only genuinely published, immutable proof-checked revisions.
 exportVerified(revision){const r=this.#revision(revision);return this.#graph.export(r.snapshot).map(node=>({node,codegenKey:this.#graph.inspect(r.snapshot,node.id).keys.codegen}));}
 run(revision,id,args){const r=this.#revision(revision);const f=this.#read(r.snapshot,id);return this.#typedMemory&&isSlice(f.interface)?interpretSlice(f,args,k=>this.#read(r.snapshot,k)):execute(k=>this.#read(r.snapshot,k),id,args);}
}
