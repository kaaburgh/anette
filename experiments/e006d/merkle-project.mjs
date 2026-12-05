// Trusted local experiment: structurally shared metadata and real proof/test gating.
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {ReceiptAuthority,certificateDigest} from '../e005/receipts.mjs';
import {Rejected} from '../e005/proof.mjs';
import {ProofProject} from '../e005/project.mjs';
import {OUTBOX_POLICY,validateOutboxPolicy,createOutboxSchema,enqueueEffects,auditOutbox,EffectSession} from '../e008c/outbox.mjs';
import {MULTI_POLICY,validateMultiPolicy,createMultiSchema,initializeMulti,readMulti,auditMulti,MultiSession} from '../e008b/multi.mjs';
import {STATE_POLICY,validateStatePolicy,createStateSchema,initializeState,auditState,auditStateLedger,StateSession} from '../e008a/state.mjs';
import {FUSED_BACKEND} from '../e007j/fused.mjs';
import {prepareOptimized} from '../e007q/optimized.mjs';
import {SHARED_BACKEND} from '../e007j/shared.mjs';
import {TYPED_BACKEND} from '../e007j/semantics.mjs';
import {BACKEND,prepareComponents,runComponent,runTypedComponent,binaryDigest} from '../e006g/components.mjs';
import {prepareExecutable} from '../e007/wasm.mjs';
import {Conflict} from '../e006/durable.mjs';

const POLICY='merkle-affine-proof-test-v1',MAX_NODES=10000,MAX_OBJECT=2*1024*1024;
const sha=b=>createHash('sha256').update(b).digest('hex');
const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const validId=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(x);
function canonical(x){
 if(x===null||typeof x==='string'||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)))return JSON.stringify(x);
 if(Array.isArray(x)){if(Object.keys(x).length!==x.length||Array.from({length:x.length},(_,i)=>Object.hasOwn(x,i)).includes(false))throw Error('sparse/non-JSON array');return '['+x.map(canonical).join(',')+']';}
 if(x&&Object.getPrototypeOf(x)===Object.prototype)return '{'+Object.keys(x).sort(cmp).map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
 throw Error('non-JSON value');
}
function shape(x,keys){if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))throw Error('invalid object shape');}
function normalized(x){return JSON.parse(canonical(x));}
function gen(x,zero=false){if(!Number.isSafeInteger(x)||x<(zero?0:1))throw Error('invalid generation');return x;}
function split(n){return Math.floor(n/2);}
function syncDir(p){const fd=fs.openSync(p,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
export class MerkleProject{
 #db;#beforeCommit;#beforeExecutable;#executable;#components;#typed;#shared;#optimized;#state;#multi;#outbox;#effectClock;#beforeStateCommit;#beforeOptimize;#componentBackend;#policy;#authority;#receiptQuery;#warm=null;#pins=new WeakMap();#candidates=new WeakMap();#completed=new WeakMap();#closed=false;#maxPins;#maxCandidates;#maxEvidenceEntries;
 #stats={objectReads:0,replays:0,warmPins:0,incrementalStages:0,newObjects:0,newBytes:0,cacheFallbacks:0,receiptHits:0,receiptMisses:0,proofChecks:0,testChecks:0,receiptWriteFailures:0};
 constructor(root,{beforeCommit,beforeExecutable,beforeOptimize,beforeStateCommit,effectClock,receiptKey,receiptEpoch,maxPins,maxCandidates,maxEvidenceEntries,executable=false}={}){
  if(![false,true,'components','typed-components','typed-shared-components','typed-optimized-components','transactional-components','transactional-multi-components','transactional-outbox-components'].includes(executable))throw Error('invalid executable policy');this.#executable=executable===true;this.#outbox=executable==='transactional-outbox-components';this.#effectClock=effectClock;this.#multi=executable==='transactional-multi-components'||this.#outbox;this.#state=executable==='transactional-components'||this.#multi;this.#beforeStateCommit=beforeStateCommit;this.#optimized=executable==='typed-optimized-components'||this.#state;this.#shared=executable==='typed-shared-components'||this.#optimized;this.#beforeOptimize=beforeOptimize;this.#typed=executable==='typed-components'||this.#shared;this.#components=executable==='components'||this.#typed;this.#componentBackend=this.#shared?SHARED_BACKEND:this.#typed?TYPED_BACKEND:BACKEND;this.#policy=POLICY+(this.#components?'+'+this.#componentBackend:this.#executable?'+wasm-release-v1':'')+(this.#optimized?'+'+FUSED_BACKEND:'')+(this.#state?'+'+(this.#outbox?OUTBOX_POLICY:this.#multi?MULTI_POLICY:STATE_POLICY):'');this.#beforeExecutable=beforeExecutable;const schema=this.#outbox?12:this.#multi?11:this.#state?10:this.#optimized?9:this.#shared?8:this.#typed?7:this.#components?3:this.#executable?2:1;
  for(const [name,value,max] of [['maxPins',maxPins,1024],['maxCandidates',maxCandidates,128],['maxEvidenceEntries',maxEvidenceEntries,1000000]])if(value!==undefined&&(!Number.isInteger(value)||value<1||value>max))throw Error('invalid '+name);
  this.#maxPins=maxPins;this.#maxCandidates=maxCandidates;this.#maxEvidenceEntries=maxEvidenceEntries;
  if(maxPins!==undefined)this.#pins=new Map();
  if(maxCandidates!==undefined)this.#candidates=new Map();
  if(receiptKey!==undefined)this.#authority=new ReceiptAuthority(receiptKey,receiptEpoch);else if(receiptEpoch!==undefined)throw Error('receipt epoch requires key');
  const dir=fs.realpathSync(root);this.#db=new DatabaseSync(path.join(dir,'merkle.sqlite'));this.#beforeCommit=beforeCommit;
  try{
   this.#db.exec('PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
   this.#db.exec('BEGIN IMMEDIATE');
   try{
    const v=this.#db.prepare('PRAGMA user_version').get().user_version;
    if(v===0){
     if(this.#db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").get().n!==0)throw Error('unknown existing database');
     this.#db.exec("CREATE TABLE policy (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL); CREATE TABLE objects (digest TEXT PRIMARY KEY, payload BLOB NOT NULL); CREATE TABLE revisions (generation INTEGER PRIMARY KEY CHECK(generation>0), root TEXT NOT NULL REFERENCES objects(digest), snapshot TEXT NOT NULL, previous_generation INTEGER REFERENCES revisions(generation), kind TEXT NOT NULL CHECK(kind IN ('bootstrap','publish','rollback')), source_generation INTEGER REFERENCES revisions(generation)); CREATE TABLE head (id INTEGER PRIMARY KEY CHECK(id=1),generation INTEGER REFERENCES revisions(generation)); INSERT INTO head VALUES(1,NULL); PRAGMA user_version=1;");
     if(this.#state){if(this.#multi){createMultiSchema(this.#db);if(this.#outbox)createOutboxSchema(this.#db);}else createStateSchema(this.#db);}if(schema!==1)this.#db.exec('PRAGMA user_version='+schema+';');this.#db.prepare('INSERT INTO policy VALUES(1,?)').run(this.#policy);
    }else if(v!==schema||this.#db.prepare('SELECT value FROM policy WHERE id=1').get()?.value!==this.#policy)throw Error('unsupported merkle policy/version');
    this.#db.exec('CREATE TABLE IF NOT EXISTS evidence (scope TEXT NOT NULL,kind TEXT NOT NULL,artifact TEXT NOT NULL,witness TEXT NOT NULL,mac TEXT NOT NULL,PRIMARY KEY(scope,kind,artifact,witness));');
    this.#db.exec('COMMIT');syncDir(dir);
    this.#receiptQuery=this.#db.prepare('SELECT scope,kind,artifact,witness,mac FROM evidence WHERE scope=? AND kind=? AND artifact=? AND witness=?');
   }catch(e){try{this.#db.exec('ROLLBACK');}catch{}throw e;}
  }catch(e){this.#db.close();throw e;}
 }
 #ensureOpen(){if(this.#closed)throw new Rejected('closed','project closed');}
 #capacity(kind){this.#ensureOpen();const map=kind==='pin'?this.#pins:this.#candidates,limit=kind==='pin'?this.#maxPins:this.#maxCandidates;if(limit!==undefined&&map.size>=limit)throw new Rejected('resource',kind+' handle limit reached');}
 evidenceUsage(pin){return this.#pinned(pin).project.evidenceUsage;}
 resourceUsage(){return {closed:this.#closed,pins:this.#maxPins===undefined?null:this.#pins.size,maxPins:this.#maxPins??null,candidates:this.#maxCandidates===undefined?null:this.#candidates.size,maxCandidates:this.#maxCandidates??null};}
 releasePin(pin){this.#ensureOpen();if(!this.#pins.delete(pin))throw Error('unknown pinned revision');return true;}
 discardCandidate(candidate){this.#ensureOpen();if(!this.#candidates.delete(candidate))throw Error('unknown candidate');return true;}
 close(){if(this.#closed)return;this.#closed=true;this.#warm=null;this.#pins=this.#maxPins===undefined?new WeakMap():new Map();this.#candidates=this.#maxCandidates===undefined?new WeakMap():new Map();this.#completed=new WeakMap();this.#db.close();}
 get stats(){return {...this.#stats};}
 storage(){this.#ensureOpen();const r=this.#db.prepare('SELECT count(*) AS objects,coalesce(sum(length(payload)),0) AS bytes FROM objects').get();return {...r};}
 head(){this.#ensureOpen();const r=this.#db.prepare('SELECT generation FROM head WHERE id=1').get();if(!r)throw Error('missing head');return r.generation===null?0:gen(r.generation);}
 history(){this.#ensureOpen();return this.#db.prepare('SELECT * FROM revisions ORDER BY generation').all().map(r=>({...r}));}
 #row(g){gen(g);const r=this.#db.prepare('SELECT * FROM revisions WHERE generation=?').get(g);if(!r||!digest(r.root)||!digest(r.snapshot))throw Error('unknown or invalid revision');return r;}
 #put(value,pending){const bytes=Buffer.from(canonical(value));if(bytes.length>MAX_OBJECT)throw Error('object too large');const id=sha(bytes);pending.set(id,bytes);return id;}
 #read(id,pending){
  if(!digest(id))throw Error('invalid object digest');this.#stats.objectReads++;
  const raw=pending?.get(id)??this.#db.prepare('SELECT payload FROM objects WHERE digest=?').get(id)?.payload;
  if(raw===undefined)throw Error('missing Merkle object '+id);
  const bytes=Buffer.from(raw);if(bytes.length>MAX_OBJECT||sha(bytes)!==id)throw Error('Merkle object corruption '+id);
  const value=JSON.parse(bytes.toString('utf8'));if(!Buffer.from(canonical(value)).equals(bytes))throw Error('noncanonical Merkle object');return value;
 }
 #root(root,pending){
  const record=this.#read(root,pending);shape(record,['kind','policy','count','topology','tree',...(this.#executable?['executable']:[]),...(this.#optimized?['optimized']:[]),...(this.#state?['statePolicy']:[])]);
  if(record.kind!=='manifest'||record.policy!==this.#policy||(this.#executable&&!digest(record.executable))||(this.#optimized&&!digest(record.optimized))||(this.#state&&!digest(record.statePolicy))||!Number.isInteger(record.count)||record.count<1||record.count>MAX_NODES||!digest(record.topology)||!digest(record.tree))throw Error('invalid manifest root');
  return record;
 }
 #artifact(record,pending){
  if(!this.#executable)throw Error('executable policy required');
  const obj=this.#read(record.executable,pending);shape(obj,['kind','encoding','bytes','binaryDigest']);
  if(obj.kind!=='executable'||obj.encoding!=='base64'||typeof obj.bytes!=='string'||!digest(obj.binaryDigest))throw Error('invalid executable object');
  const bytes=Buffer.from(obj.bytes,'base64');if(bytes.toString('base64')!==obj.bytes||sha(bytes)!==obj.binaryDigest)throw Error('executable corruption');return bytes;
 }
 #prepareArtifact(records,pending){
  this.#beforeExecutable?.();const bytes=prepareExecutable(records);
  return this.#put({kind:'executable',encoding:'base64',bytes:Buffer.from(bytes).toString('base64'),binaryDigest:sha(bytes)},pending);
 }
 #info(root,pending){
  const record=this.#root(root,pending),t=this.#read(record.topology,pending);shape(t,['kind','ids']);
  if(t.kind!=='topology'||!Array.isArray(t.ids)||t.ids.length!==record.count||t.ids.some((id,i)=>!validId(id)||(i>0&&cmp(t.ids[i-1],id)>=0)))throw Error('invalid topology');
  return {root,record,ids:t.ids,index:new Map(t.ids.map((id,i)=>[id,i]))};
 }
 #leaf(value,id){
  shape(value,['kind','node','certificate',...(this.#components?['artifact']:[])]);if(this.#components&&!digest(value.artifact))throw Error('invalid component artifact reference');if(value.kind!=='leaf')throw Error('expected leaf');
  shape(value.node,['id','interface','contract','implementation','tests','dependencies']);
  if(value.node.id!==id)throw Error('leaf identity mismatch');return value;
 }
 #branch(value,count){shape(value,['kind','count','left','right']);if(value.kind!=='branch'||value.count!==count||!digest(value.left)||!digest(value.right))throw Error('invalid branch');return value;}
 #lookup(info,index,pending){
  let h=info.record.tree,lo=0,n=info.record.count;
  while(n>1){const b=this.#branch(this.#read(h,pending),n),k=split(n);if(index<lo+k){h=b.left;n=k;}else{h=b.right;lo+=k;n-=k;}}
  if(lo!==index)throw Error('leaf index mismatch');return this.#leaf(this.#read(h,pending),info.ids[index]);
 }
 #manifest(info,pending){
  const nodes=[],certificates=[],artifacts=new Map();
  const walk=(h,lo,n)=>{
   const v=this.#read(h,pending);
   if(n===1){const l=this.#leaf(v,info.ids[lo]);nodes.push(l.node);certificates.push({id:l.node.id,certificate:l.certificate});if(this.#components)artifacts.set(l.node.id,l.artifact);return;}
   const b=this.#branch(v,n),k=split(n);walk(b.left,lo,k);walk(b.right,lo+k,n-k);
  };
  walk(info.record.tree,0,info.record.count);return {nodes,certificates,...(this.#components?{artifacts}:{})};
 }
 #lookupReceipt(project,c,id,kind,certificate){
  if(!this.#authority)return false;
  const key=project.inspect(c,id).keys[kind];let witness='';
  if(kind==='verify'){try{witness=certificateDigest(certificate);}catch{this.#stats.receiptMisses++;return false;}}
  const r=this.#receiptQuery.get(this.#authority.scope,kind,key,witness);
  const ok=project.restoreEvidence(c,id,kind,r,certificate);
  this.#stats[ok?'receiptHits':'receiptMisses']++;return ok;
 }
 #checkProof(project,c,id,certificate,receipts){
  this.#stats.proofChecks++;const r=project.verify(c,id,certificate);if(r.receipt)receipts.push(r.receipt);
 }
 #checkTest(project,c,id,receipts){
  this.#stats.testChecks++;const r=project.test(c,id);if(r.status!=='passed')throw Error('independent test failed: '+id);if(r.receipt)receipts.push(r.receipt);
 }
 #writeReceipts(receipts){
  if(!receipts.length)return;
  const put=this.#db.prepare('INSERT INTO evidence(scope,kind,artifact,witness,mac) VALUES(?,?,?,?,?) ON CONFLICT(scope,kind,artifact,witness) DO UPDATE SET mac=excluded.mac');
  for(const r of receipts)put.run(r.scope,r.kind,r.artifact,r.witness,r.mac);
 }
 #persistCache(receipts){
  if(!receipts.length)return;
  // Cache is optional. Failed cache refresh must not turn a successfully verified pin into an unverified one.
  try{this.#db.exec('BEGIN IMMEDIATE');try{this.#writeReceipts(receipts);this.#db.exec('COMMIT');}catch(e){try{this.#db.exec('ROLLBACK');}catch{}throw e;}}
  catch{this.#stats.receiptWriteFailures++;}
 }
 #verifyManifest(m,useReceipts){
  const project=new ProofProject(m.nodes,{receiptAuthority:this.#authority,typedMemory:this.#typed,maxEvidenceEntries:this.#maxEvidenceEntries}),c=project.bootstrap,receipts=[];
  for(const x of m.certificates)if(!useReceipts||!this.#lookupReceipt(project,c,x.id,'verify',x.certificate))this.#checkProof(project,c,x.id,x.certificate,receipts);
  for(const n of m.nodes)if(!useReceipts||!this.#lookupReceipt(project,c,n.id,'test'))this.#checkTest(project,c,n.id,receipts);
  const revision=project.publish(c);return {project,revision,receipts};
 }
 #componentObject(ref,key,pending){
  const o=this.#read(ref,pending);shape(o,['kind','backend','codegenKey','bytes','binaryDigest']);
  if(o.kind!=='component-executable'||o.backend!==this.#componentBackend||o.codegenKey!==key||typeof o.bytes!=='string')throw Error('component artifact key mismatch');
  const bytes=Buffer.from(o.bytes,'base64');if(bytes.toString('base64')!==o.bytes||binaryDigest(bytes)!==o.binaryDigest)throw Error('component artifact corruption');return bytes;
 }
 #putComponent(key,bytes,objects){return this.#put({kind:'component-executable',backend:this.#componentBackend,codegenKey:key,bytes:Buffer.from(bytes).toString('base64'),binaryDigest:binaryDigest(bytes)},objects);}
 #optimizedObject(ref,key,pending){
  const o=this.#read(ref,pending);shape(o,['kind','backend','optimizationKey','bytes','binaryDigest']);
  if(o.kind!=='optimized-executable'||o.backend!==FUSED_BACKEND||o.optimizationKey!==key||typeof o.bytes!=='string')throw Error('optimized artifact key mismatch');
  const bytes=Buffer.from(o.bytes,'base64');if(bytes.toString('base64')!==o.bytes||binaryDigest(bytes)!==o.binaryDigest)throw Error('optimized artifact corruption');return bytes;
 }
 #optimizedIndex(ref,pending){
  const o=this.#read(ref,pending);shape(o,['kind','entries']);
  if(o.kind!=='optimized-index'||!Array.isArray(o.entries)||o.entries.length>64)throw Error('invalid optimized index');
  for(let i=0;i<o.entries.length;i++){const e=o.entries[i];shape(e,['id','key','ref']);if(!validId(e.id)||!digest(e.key)||!digest(e.ref)||(i>0&&cmp(o.entries[i-1].id,e.id)>=0))throw Error('invalid optimized index entry');}
  return o.entries;
 }
 #prepareOptimized(ids,read,objects,existing){
  this.#beforeOptimize?.();
  const prior=existing===undefined?null:new Map(this.#optimizedIndex(existing,objects).map(e=>[e.id,e]));
  const result=prepareOptimized(ids,read,prior?{load:(id,key)=>{const e=prior.get(id);if(!e||e.key!==key)throw Error('missing or stale optimized artifact');return {ref:e.ref,bytes:this.#optimizedObject(e.ref,key,objects)};}}:{put:(key,bytes)=>this.#put({kind:'optimized-executable',backend:FUSED_BACKEND,optimizationKey:key,bytes:Buffer.from(bytes).toString('base64'),binaryDigest:binaryDigest(bytes)},objects)});
  if(prior&&prior.size!==result.entries.length)throw Error('unexpected optimized artifact');
  return {runtime:result.runtime,ref:existing??this.#put({kind:'optimized-index',entries:result.entries},objects)};
 }
 #readStatePolicy(ref,read,pending){
  const o=this.#read(ref,pending);shape(o,['kind','policy']);
  if(o.kind!==(this.#outbox?OUTBOX_POLICY:this.#multi?MULTI_POLICY:STATE_POLICY))throw Error('invalid state policy object');
  const policy=this.#outbox?validateOutboxPolicy(o.policy,read,{restore:true}):(this.#multi?validateMultiPolicy:validateStatePolicy)(o.policy,read);
  if(canonical(policy)!==canonical(o.policy))throw Error('noncanonical state policy');
  return policy;
 }
 #replay(root,pending,expected,{useReceipts=true}={}){
  this.#stats.replays++;const info=this.#info(root,pending),manifest=this.#manifest(info,pending),checked=this.#verifyManifest(manifest,useReceipts);
  if(expected!==undefined&&checked.revision.snapshot.id!==expected)throw Error('snapshot identity mismatch');
  if(this.#executable){this.#beforeExecutable?.();prepareExecutable(checked.project.exportVerified(checked.revision),this.#artifact(info.record,pending));}
  if(this.#components){this.#beforeExecutable?.();const result=prepareComponents({ids:info.ids,index:info.index,shared:this.#shared,read:id=>checked.project.inspectPublished(checked.revision,id),load:(id,key)=>{const ref=manifest.artifacts.get(id);return {ref,bytes:this.#componentObject(ref,key,pending)};}});checked.runtime=result.tree;checked.arena=result.arena;}
  if(this.#optimized)checked.optimized=this.#prepareOptimized(info.ids,id=>checked.project.inspectPublished(checked.revision,id).node,pending,info.record.optimized).runtime;
  if(this.#state){checked.statePolicy=this.#readStatePolicy(info.record.statePolicy,id=>checked.project.inspectPublished(checked.revision,id).node,pending);(this.#multi?readMulti:auditState)(this.#db,checked.statePolicy);}
  return {info,...checked};
 }
 #seal(base,root,snapshot,kind,objects,cache){
  const h=Object.freeze({baseGeneration:base,root,snapshot});this.#candidates.set(h,{base,root,snapshot,kind,objects,cache});return h;
 }
 bootstrap(nodes,certificates,statePolicy){
  this.#capacity('candidate');
  if(this.#state?(statePolicy===undefined):(statePolicy!==undefined))throw Error('state policy required only for transactional project');
  if(this.head()!==0)throw new Conflict(0,this.head());
  if(!Array.isArray(nodes)||nodes.length<1||nodes.length>MAX_NODES||!Array.isArray(certificates)||certificates.length!==nodes.length)throw Error('invalid bootstrap');
  const sorted=nodes.map(normalized).sort((a,b)=>cmp(a?.id,b?.id)),ids=sorted.map(n=>n.id),certs=new Map(),idSet=new Set(ids);
  if(ids.some((id,i)=>!validId(id)||(i>0&&ids[i-1]===id)))throw Error('invalid node identity');
  for(const c of certificates){shape(c,['id','certificate']);if(!idSet.has(c.id)||certs.has(c.id))throw Error('invalid certificate identity');certs.set(c.id,normalized(c.certificate));}
  const objects=new Map();
  this.#stats.replays++;
  const checked=this.#verifyManifest({nodes:sorted,certificates:ids.map(id=>({id,certificate:certs.get(id)}))},false);
  let componentArtifacts;
  if(this.#components){this.#beforeExecutable?.();const result=prepareComponents({ids,index:new Map(ids.map((id,i)=>[id,i])),shared:this.#shared,read:id=>checked.project.inspectPublished(checked.revision,id),put:(id,key,bytes)=>this.#putComponent(key,bytes,objects)});checked.runtime=result.tree;checked.arena=result.arena;componentArtifacts=result.artifacts;}
  const build=(lo,n)=>{
   if(n===1){const leaf={kind:'leaf',node:sorted[lo],certificate:certs.get(ids[lo]),...(this.#components?{artifact:componentArtifacts.get(ids[lo])}:{})};this.#leaf(leaf,ids[lo]);return this.#put(leaf,objects);}
   const k=split(n);return this.#put({kind:'branch',count:n,left:build(lo,k),right:build(lo+k,n-k)},objects);
  };
  const topology=this.#put({kind:'topology',ids},objects),tree=build(0,ids.length);
  const record={kind:'manifest',policy:this.#policy,count:ids.length,topology,tree};
  if(this.#executable)record.executable=this.#prepareArtifact(checked.project.exportVerified(checked.revision),objects);
  if(this.#optimized){const o=this.#prepareOptimized(ids,id=>checked.project.inspectPublished(checked.revision,id).node,objects);record.optimized=o.ref;checked.optimized=o.runtime;}
  if(this.#state){checked.statePolicy=(this.#outbox?validateOutboxPolicy:this.#multi?validateMultiPolicy:validateStatePolicy)(normalized(statePolicy),id=>checked.project.inspectPublished(checked.revision,id).node);record.statePolicy=this.#put({kind:this.#outbox?OUTBOX_POLICY:this.#multi?MULTI_POLICY:STATE_POLICY,policy:checked.statePolicy},objects);}
  const root=this.#put(record,objects);checked.info=this.#info(root,objects);
  return this.#seal(0,root,checked.revision.snapshot.id,'bootstrap',objects,{checked,receipts:checked.receipts});
 }
 #pinned(h){this.#ensureOpen();const p=this.#pins.get(h);if(!p)throw Error('unknown pinned revision');return p;}
 pin(g){
  this.#capacity('pin');g=g??this.head();const row=this.#row(g);let checked;
  if(this.#warm?.info.root===row.root){
   // Verify root record; unchanged children are trusted immutable objects on the warm path.
   // Audit/restart verifies every referenced object. Warm execution uses in-memory checked data.
   const record=this.#root(row.root);if(this.#executable)this.#artifact(record);if(this.#optimized)this.#optimizedIndex(record.optimized);if(this.#state)this.#read(record.statePolicy);checked=this.#warm;this.#stats.warmPins++;
   if(checked.revision.snapshot.id!==row.snapshot)throw Error('snapshot identity mismatch');
  }else{checked=this.#replay(row.root,undefined,row.snapshot);this.#persistCache(checked.receipts);}
  this.#warm=checked;const pin=Object.freeze({generation:g,root:row.root,snapshot:row.snapshot,...(this.#executable?{executable:checked.info.record.executable}:{})});this.#pins.set(pin,checked);return pin;
 }
 exportManifest(pin){const p=this.#pinned(pin);return this.#manifest(this.#info(p.info.root));}
 audit(g=this.head()){const row=this.#row(g),checked=this.#replay(row.root,undefined,row.snapshot,{useReceipts:false});return {generation:g,root:checked.info.root,snapshot:checked.revision.snapshot.id};}
 stage(base,edits){
  this.#capacity('candidate');const p=this.#pinned(base),info=p.info;
  if(!Array.isArray(edits)||edits.length===0)throw Error('nonempty implementation edits required');
  const replacements=new Map();
  for(const input of edits){
   shape(input,['id','implementation','certificate']);const e=normalized(input),i=info.index.get(e.id);
   if(i===undefined||replacements.has(i))throw Error('unknown or duplicate edit');
   const old=this.#lookup(info,i);replacements.set(i,{kind:'leaf',node:{...old.node,implementation:e.implementation},certificate:e.certificate,...(this.#components?{artifact:old.artifact}:{})});
  }
  const receipts=[];const {candidate,impact,stats}=p.project.stage(p.revision,[...replacements.values()].map(l=>({id:l.node.id,implementation:l.node.implementation})));
  const required=new Set([...replacements.values()].map(l=>l.node.id).concat(p.project.pending(candidate).verify));
  for(const id of required){const i=info.index.get(id),l=replacements.get(i)??this.#lookup(info,i);this.#checkProof(p.project,candidate,id,l.certificate,receipts);}
  for(const id of p.project.pending(candidate).test)this.#checkTest(p.project,candidate,id,receipts);
  const remaining=p.project.pending(candidate);if(remaining.verify.length||remaining.test.length)throw Error('publication evidence missing');
  const objects=new Map();let runtime,arena,executableStats;
  // Requirements/topology are fixed; independently checked optimized kernels
  // depend only on contracts, not implementations. Prove each edited node and
  // retest/relink the staged fallback before reusing them.
  if(this.#components){
   this.#beforeExecutable?.();
   const result=prepareComponents({ids:info.ids,index:info.index,read:id=>p.project.inspectCandidate(candidate,id),base:p.runtime,shared:this.#shared,arena:p.arena,affected:impact.test,put:(id,key,bytes)=>this.#putComponent(key,bytes,objects)});
   runtime=result.tree;arena=result.arena;executableStats=result.stats;
   // Fixed interfaces/topology: any codegen change must be an edited leaf.
   for(const [id,ref] of result.artifacts){const i=info.index.get(id);if(!replacements.has(i))throw Error('unexpected nonlocal codegen change');replacements.get(i).artifact=ref;}
   for(const id of impact.codegen)if(!result.artifacts.has(id))throw Error('missing executable codegen change');
  }
  const indices=[...replacements.keys()].sort((a,b)=>a-b);
  const update=(h,lo,n,changed)=>{
   if(!changed.length)return h;
   if(n===1){if(changed.length!==1||changed[0]!==lo)throw Error('invalid leaf update');return this.#put(replacements.get(lo),objects);}
   const b=this.#branch(this.#read(h),n),k=split(n),left=changed.filter(i=>i<lo+k),right=changed.filter(i=>i>=lo+k);
   return this.#put({kind:'branch',count:n,left:update(b.left,lo,k,left),right:update(b.right,lo+k,n-k,right)},objects);
  };
  const tree=update(info.record.tree,0,info.record.count,indices),record={...info.record,tree};
  if(this.#executable)record.executable=this.#prepareArtifact(p.project.exportReadyCandidate(candidate),objects);
  const root=this.#put(record,objects);
  this.#stats.incrementalStages++;
  return this.#seal(base.generation,root,candidate.snapshot.id,'publish',objects,{project:p.project,candidate,info:{...info,root,record},receipts,impact,stats,runtime,arena,executableStats,optimized:p.optimized,statePolicy:p.statePolicy});
 }
 inspect(pin,id){const p=this.#pinned(pin);return p.project.inspectPublished(p.revision,id);}
 listSymbols(pin,prefix='',limit=100,after=''){
  const p=this.#pinned(pin),ids=p.info.ids;
  if(typeof prefix!=='string'||typeof after!=='string'||prefix.length>128||after.length>128||!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid search options');
  let lo=0,hi=ids.length;while(lo<hi){const mid=(lo+hi)>>1;if(ids[mid]<prefix||ids[mid]<=after)lo=mid+1;else hi=mid;}
  const values=[];for(let i=lo;i<ids.length&&values.length<limit+1&&ids[i].startsWith(prefix);i++)values.push(ids[i]);
  return {ids:values.slice(0,limit),next:values.length>limit?values[limit-1]:null};
 }
 proposalDetails(candidate){this.#ensureOpen();const c=this.#candidates.get(candidate);if(!c){const done=this.#completed.get(candidate);if(done?.details)return normalized(done.details);throw Error('unknown implementation candidate');}if(c.kind!=='publish')throw Error('unknown implementation candidate');return normalized({impact:c.cache.impact,stats:c.cache.stats,...(this.#components?{executable:c.cache.executableStats}:{})});}
 executableArtifact(pin){const p=this.#pinned(pin);return this.#artifact(p.info.record);}
 componentArtifact(pin,id){const p=this.#pinned(pin);if(!this.#components)throw Error('component policy required');const i=p.info.index.get(id);if(i===undefined)throw Error('unknown component');const l=this.#lookup(p.info,i),key=p.project.inspectPublished(p.revision,id).keys.codegen;return {ref:l.artifact,bytes:this.#componentObject(l.artifact,key)};}
 runTyped(pin,id,input,param){const p=this.#pinned(pin);if(!this.#typed)throw Error('typed component policy required');return runTypedComponent(p.runtime,p.info.index,p.info.ids.length,id,input,param);}
 optimizedArtifact(pin,id){const p=this.#pinned(pin);if(!this.#optimized)throw Error('optimized policy required');const e=p.optimized.get(id);if(!e)return null;return {key:e.key,ref:e.ref,bytes:this.#optimizedObject(e.ref,e.key)};}
 runOptimized(pin,id,input,param){const p=this.#pinned(pin);if(!this.#optimized)throw Error('optimized policy required');const e=p.optimized.get(id);return e?e.run(input,param):this.runTyped(pin,id,input,param);}
 auditState(pin){if(!this.#state)throw Error('transactional policy required');const p=this.#pinned(pin);const read=id=>p.project.inspectPublished(p.revision,id).node;return (this.#multi?auditMulti:auditStateLedger)(this.#db,p.statePolicy,read,this.#outbox?{auditEffects:()=>auditOutbox(this.#db,p.statePolicy,read)}:undefined);}
 effectSession(pin,grants){if(!this.#outbox)throw Error('outbox policy required');const p=this.#pinned(pin);return new EffectSession(this.#db,p.statePolicy,grants,{clock:this.#effectClock,ensureOpen:()=>this.#ensureOpen()});}
 stateSession(pin,grants){
  if(!this.#state)throw Error('transactional policy required');const p=this.#pinned(pin),policyRef=p.info.record.statePolicy,policy=p.statePolicy;
  const Session=this.#multi?MultiSession:StateSession;return new Session(this.#db,policy,grants,{ensureOpen:()=>this.#ensureOpen(),head:()=>this.head(),checkPin:h=>{
   const q=this.#pinned(h);if(q.info.record.statePolicy!==policyRef)throw Error('state capability policy mismatch');
   return {generation:h.generation};
  },execute:(h,id,args)=>this.run(h,id,args),beforeCommit:this.#beforeStateCommit,afterWrite:this.#outbox?x=>enqueueEffects(this.#db,policy,x):undefined});
 }
 runInterpreter(pin,id,args){const p=this.#pinned(pin);return p.project.run(p.revision,id,args);}
 run(pin,id,args){const p=this.#pinned(pin);return this.#components?runComponent(p.runtime,p.info.index,p.info.ids.length,id,args):p.project.run(p.revision,id,args);}
 #commit(base,root,snapshot,kind,objects,source=null,receipts=[]){
  gen(base,true);const next=gen(base+1);let newObjects=0,newBytes=0;
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const actual=this.head();if(actual!==base)throw new Conflict(base,actual);
   const insert=this.#db.prepare('INSERT OR IGNORE INTO objects(digest,payload) VALUES(?,?)'),read=this.#db.prepare('SELECT payload FROM objects WHERE digest=?');
   for(const [id,bytes] of objects){
    if(sha(bytes)!==id)throw Error('invalid pending object digest');
    if(insert.run(id,bytes).changes===1){newObjects++;newBytes+=bytes.length;}
    else if(!Buffer.from(read.get(id).payload).equals(bytes))throw Error('Merkle object corruption '+id);
   }
   const record=this.#root(root);if(this.#executable)this.#artifact(record);if(this.#optimized)this.#optimizedIndex(record.optimized);
   if(this.#state){const o=this.#read(record.statePolicy);if(kind==='bootstrap')(this.#multi?initializeMulti:initializeState)(this.#db,o.policy);else if(this.#root(this.#row(base).root).statePolicy!==record.statePolicy)throw Error('state schema change requires migration');}
   this.#writeReceipts(receipts);
   this.#db.prepare('INSERT INTO revisions(generation,root,snapshot,previous_generation,kind,source_generation) VALUES(?,?,?,?,?,?)').run(next,root,snapshot,base||null,kind,source);
   if(this.#db.prepare('UPDATE head SET generation=? WHERE id=1 AND generation IS ?').run(next,base||null).changes!==1)throw Error('head compare-and-swap failed');
   this.#beforeCommit?.();this.#db.exec('COMMIT');
   this.#stats.newObjects+=newObjects;this.#stats.newBytes+=newBytes;
   return Object.freeze({generation:next,root,snapshot,newObjects,newBytes,...(this.#executable?{executable:record.executable}:{})});
  }catch(e){try{this.#db.exec('ROLLBACK');}catch{}throw e;}
 }
 publish(candidate){
  this.#ensureOpen();const c=this.#candidates.get(candidate);if(!c){const done=this.#completed.get(candidate);if(done)throw new Conflict(done.base,this.head());throw Error('unknown candidate');}
  const details=c.kind==='publish'?this.proposalDetails(candidate):null;
  const committed=this.#commit(c.base,c.root,c.snapshot,c.kind,c.objects,null,c.cache.receipts);
  try{
   let checked=c.cache.checked;
   if(!checked)checked={info:c.cache.info,project:c.cache.project,revision:c.cache.project.publish(c.cache.candidate),runtime:c.cache.runtime,arena:c.cache.arena,optimized:c.cache.optimized,statePolicy:c.cache.statePolicy};
   if(checked.revision.snapshot.id!==c.snapshot)throw Error('local snapshot mismatch');
   this.#warm=checked;
  }catch{this.#warm=null;this.#stats.cacheFallbacks++;}
  // A published candidate no longer retains its heavy staged graph, code or CAS objects.
  this.#completed.set(candidate,{base:c.base,details});this.#candidates.delete(candidate);
  return committed;
 }
 rollback(target,expectedGeneration){
  this.#ensureOpen();gen(expectedGeneration);const row=this.#row(target),checked=this.#replay(row.root,undefined,row.snapshot,{useReceipts:false});
  const r=this.#commit(expectedGeneration,row.root,row.snapshot,'rollback',new Map(),target,checked.receipts);this.#warm=checked;return r;
 }
}
