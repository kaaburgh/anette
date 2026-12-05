// E006c: trusted local publication; cold replay reference and warm incremental path.
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {DiskCAS} from '../e004/disk-cas.mjs';
import {ProofProject} from '../e005/project.mjs';
const POLICY='e006-affine-i32-proof-test-v1';
const MAX_BYTES=16*1024*1024,MAX_NODES=10000;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
function canonical(x){if(x===null||typeof x==='string'||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)))return JSON.stringify(x);if(Array.isArray(x)){if(Object.keys(x).length!==x.length||Array.from({length:x.length},(_,i)=>Object.hasOwn(x,i)).includes(false))throw Error('non-JSON array');return '['+x.map(canonical).join(',')+']';}if(x&&Object.getPrototypeOf(x)===Object.prototype)return '{'+Object.keys(x).sort(cmp).map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';throw Error('non-JSON value');}
function shape(x,keys){if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))throw Error('invalid request shape');}
function syncDir(p){const fd=fs.openSync(p,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function generation(n,zero=false){if(!Number.isSafeInteger(n)||n<(zero?0:1))throw Error('invalid generation');return n;}
export class Conflict extends Error{constructor(expected,actual){super('stale base generation '+expected+'; head '+actual);this.code='conflict';this.expected=expected;this.actual=actual;}}
export class RebaseConflict extends Error{constructor(ids){super('overlapping component edits: '+ids.join(','));this.code='merge_conflict';this.ids=Object.freeze([...ids]);}}
export class DurableProject{
 #db;#cas;#candidates=new WeakMap();#pins=new WeakMap();#beforeCommit;#gate;#mode;#warm=null;#stats={replays:0,warmPins:0,incrementalStages:0,cacheFallbacks:0};
 constructor(root,{beforeCommit,mode='incremental',executableGate}={}){
  if(executableGate!==undefined&&typeof executableGate!=='function')throw Error('invalid executable gate');this.#gate=executableGate;
  const schema=executableGate?2:1,policy=executableGate?POLICY+'+wasm-release-v1':POLICY;
  if(!['full','incremental'].includes(mode))throw Error('unknown replay mode');this.#mode=mode;
  const dir=fs.realpathSync(root),blobs=path.join(dir,'blobs');fs.mkdirSync(blobs,{recursive:true,mode:0o700});syncDir(dir);this.#cas=new DiskCAS(blobs);
  this.#beforeCommit=beforeCommit;this.#db=new DatabaseSync(path.join(dir,'publication.sqlite'));
  try{
   this.#db.exec('PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
   this.#db.exec('BEGIN IMMEDIATE');
   try{
    const version=this.#db.prepare('PRAGMA user_version').get().user_version;
    if(version===0){
     if(this.#db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").get().n!==0)throw Error('unknown existing database');
     this.#db.exec("CREATE TABLE policy (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL); CREATE TABLE revisions (generation INTEGER PRIMARY KEY CHECK(generation>0), manifest TEXT NOT NULL, snapshot TEXT NOT NULL, previous_generation INTEGER REFERENCES revisions(generation), kind TEXT NOT NULL CHECK(kind IN ('bootstrap','publish','rollback')), source_generation INTEGER REFERENCES revisions(generation)); CREATE TABLE head (id INTEGER PRIMARY KEY CHECK(id=1), generation INTEGER REFERENCES revisions(generation)); INSERT INTO head VALUES(1,NULL); PRAGMA user_version=1;");
     if(schema===2)this.#db.exec('ALTER TABLE revisions ADD COLUMN executable TEXT; PRAGMA user_version=2;');
     this.#db.prepare('INSERT INTO policy VALUES(1,?)').run(policy);
    }else if(version!==schema||this.#db.prepare('SELECT value FROM policy WHERE id=1').get()?.value!==policy)throw Error('unsupported database policy/version');
    this.#db.exec('COMMIT');syncDir(dir);
   }catch(e){try{this.#db.exec('ROLLBACK');}catch{}throw e;}
  }catch(e){this.#db.close();throw e;}
 }
 close(){this.#warm=null;this.#db.close();}
 get stats(){return {...this.#stats};}
 head(){const r=this.#db.prepare('SELECT generation FROM head WHERE id=1').get();if(!r)throw Error('missing head');return r.generation===null?0:generation(r.generation);}
 history(){return this.#db.prepare('SELECT * FROM revisions ORDER BY generation').all().map(r=>({...r}));}
 #row(g){generation(g);const r=this.#db.prepare('SELECT * FROM revisions WHERE generation=?').get(g);if(!r||!digest(r.manifest)||!digest(r.snapshot)||(this.#gate&&!digest(r.executable)))throw Error('unknown or invalid revision '+g);return r;}
 #normalize(nodes,certificates){
  if(!Array.isArray(nodes)||nodes.length<1||nodes.length>MAX_NODES||!Array.isArray(certificates)||certificates.length!==nodes.length)throw Error('invalid manifest size');
  const ids=new Set(),sorted=nodes.slice().sort((a,b)=>cmp(a?.id,b?.id));for(const n of sorted){if(!n||typeof n.id!=='string'||ids.has(n.id))throw Error('invalid node identity');ids.add(n.id);}
  const c=certificates.slice().sort((a,b)=>cmp(a?.id,b?.id)),seen=new Set();for(const x of c){shape(x,['id','certificate']);if(!ids.has(x.id)||seen.has(x.id))throw Error('invalid certificate identity');seen.add(x.id);}
  const bytes=Buffer.from(canonical({policy:POLICY,nodes:sorted,certificates:c}));if(bytes.length>MAX_BYTES)throw Error('manifest too large');return bytes;
 }
 #replay(bytes){
  this.#stats.replays++;
  if(bytes.length>MAX_BYTES)throw Error('manifest too large');const m=JSON.parse(bytes.toString('utf8'));shape(m,['policy','nodes','certificates']);if(m.policy!==POLICY)throw Error('unsupported manifest policy');
  if(!this.#normalize(m.nodes,m.certificates).equals(bytes))throw Error('noncanonical manifest');
  const p=new ProofProject(m.nodes),b=p.bootstrap;
  for(const x of m.certificates)p.verify(b,x.id,x.certificate);
  for(const n of m.nodes){const t=p.test(b,n.id);if(t.status!=='passed')throw Error('independent test failed: '+n.id);}
  const revision=p.publish(b);
  return {manifest:m,project:p,revision};
 }
 #prepare(nodes,certificates,base,kind){
  const bytes=this.#normalize(nodes,certificates),checked=this.#replay(bytes);
  return this.#seal(bytes,checked.revision.snapshot.id,base,kind,{checked});
 }
 #seal(bytes,snapshot,base,kind,cache){
  let executable;
  if(this.#gate){
   const records=cache.checked?cache.checked.project.exportVerified(cache.checked.revision):cache.project.exportReadyCandidate(cache.candidate);
   executable=this.#cas.put(this.#gate(records));
  }
  const manifest=this.#cas.put(bytes),handle=Object.freeze({baseGeneration:base,manifest,snapshot,...(this.#gate?{executable}:{})});this.#candidates.set(handle,{base,manifest,snapshot,kind,cache,executable});return handle;
 }
 bootstrap(nodes,certificates){if(this.head()!==0)throw new Conflict(0,this.head());return this.#prepare(nodes,certificates,0,'bootstrap');}
 pin(g=this.head()){
  const row=this.#row(g),bytes=this.#cas.get(row.manifest);let checked;
  if(this.#mode==='incremental'&&this.#warm?.manifest===row.manifest){checked=this.#warm.checked;this.#stats.warmPins++;}
  else checked=this.#replay(bytes);
  if(checked.revision.snapshot.id!==row.snapshot)throw Error('snapshot identity mismatch');
  if(this.#mode==='incremental')this.#warm={manifest:row.manifest,checked};
  if(this.#gate){
   const bytes=this.#cas.get(row.executable),verified=this.#gate(checked.project.exportVerified(checked.revision),bytes);
   if(!Buffer.from(verified).equals(bytes))throw Error('executable gate changed persisted bytes');
  }
  const handle=Object.freeze({generation:g,manifest:row.manifest,snapshot:row.snapshot,...(this.#gate?{executable:row.executable}:{})});this.#pins.set(handle,checked);return handle;
 }
 #pinned(h){const p=this.#pins.get(h);if(!p)throw Error('unknown pinned revision');return p;}
 stage(base,edits){
  const p=this.#pinned(base);if(!Array.isArray(edits)||edits.length===0)throw Error('nonempty implementation edits required');
  const replacements=new Map(),ids=new Set(p.manifest.nodes.map(n=>n.id));
  for(const e of edits){shape(e,['id','implementation','certificate']);if(!ids.has(e.id)||replacements.has(e.id))throw Error('unknown or duplicate edit');replacements.set(e.id,e);}
  const nodes=p.manifest.nodes.map(n=>replacements.has(n.id)?{...n,implementation:replacements.get(n.id).implementation}:n);
  const certs=p.manifest.certificates.map(c=>replacements.has(c.id)?{id:c.id,certificate:replacements.get(c.id).certificate}:c);
  if(this.#mode==='full')return this.#prepare(nodes,certs,base.generation,'publish');
  // Normalize first; verify the exact bytes that will be persisted, not mutable caller objects.
  const bytes=this.#normalize(nodes,certs),manifest=JSON.parse(bytes.toString('utf8')),normalized=new Map(manifest.nodes.map(n=>[n.id,n])),certMap=new Map(manifest.certificates.map(c=>[c.id,c.certificate]));
  const {candidate}=p.project.stage(p.revision,[...replacements.keys()].map(id=>({id,implementation:normalized.get(id).implementation})));
  // Always validate edited witnesses, even if an equivalent program's proof key is cached.
  const required=new Set([...replacements.keys(),...p.project.pending(candidate).verify]);
  for(const id of required)p.project.verify(candidate,id,certMap.get(id));
  for(const id of p.project.pending(candidate).test){if(p.project.test(candidate,id).status!=='passed')throw Error('independent test failed: '+id);}
  const pending=p.project.pending(candidate);if(pending.verify.length||pending.test.length)throw Error('publication evidence missing');
  this.#stats.incrementalStages++;
  return this.#seal(bytes,candidate.snapshot.id,base.generation,'publish',{manifest,project:p.project,candidate});
 }
 // Explicit conservative three-way rebase; does not publish or silently retry.
 rebase(candidate,head=this.pin()){
  const c=this.#candidates.get(candidate);if(!c||c.kind!=='publish'||c.base===0)throw Error('rebase requires known implementation candidate');
  const current=this.#pinned(head),base=this.#pinned(this.pin(c.base)),staged=this.#replay(this.#cas.get(c.manifest));
  if(staged.revision.snapshot.id!==c.snapshot)throw Error('snapshot identity mismatch');
  const map=p=>new Map(p.manifest.nodes.map(n=>[n.id,n])),cert=p=>new Map(p.manifest.certificates.map(x=>[x.id,x.certificate]));
  const bn=map(base),sn=map(staged),hn=map(current),bc=cert(base),sc=cert(staged),hc=cert(current);
  const staticPart=n=>{const {implementation,...rest}=n;return rest;};
  if(bn.size!==sn.size||bn.size!==hn.size)throw Error('topology changed; explicit migration required');
  const edits=[],overlap=[];
  for(const [id,b] of bn){
   const s=sn.get(id),h=hn.get(id);
   if(!s||!h||canonical(staticPart(b))!==canonical(staticPart(s))||canonical(staticPart(b))!==canonical(staticPart(h)))throw Error('requirements/topology changed; explicit migration required');
   const original=canonical([b.implementation,bc.get(id)]),proposed=canonical([s.implementation,sc.get(id)]),latest=canonical([h.implementation,hc.get(id)]);
   if(original===proposed)continue;
   if(original!==latest)overlap.push(id);
   else edits.push({id,implementation:s.implementation,certificate:sc.get(id)});
  }
  if(overlap.length)throw new RebaseConflict(overlap);
  if(!edits.length)throw Error('no effective edits to rebase');
  return this.stage(head,edits);
 }
 // Trusted backend adapter: pin was replay-verified or derived from verified evidence.
 exportVerified(pin){const p=this.#pinned(pin);return p.project.exportVerified(p.revision);}
 run(pin,id,args){const p=this.#pinned(pin);return p.project.run(p.revision,id,args);}
 executableArtifact(pin){this.#pinned(pin);if(!this.#gate)throw Error('executable gate required');return this.#cas.get(pin.executable);}
 #commit(base,manifest,snapshot,kind,source=null,executable){
  generation(base,true);this.#cas.get(manifest);if(this.#gate)this.#cas.get(executable);const next=generation(base+1);
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const actual=this.head();if(actual!==base)throw new Conflict(base,actual);
   if(this.#gate)this.#db.prepare('INSERT INTO revisions (generation,manifest,snapshot,previous_generation,kind,source_generation,executable) VALUES(?,?,?,?,?,?,?)').run(next,manifest,snapshot,base||null,kind,source,executable);
   else this.#db.prepare('INSERT INTO revisions (generation,manifest,snapshot,previous_generation,kind,source_generation) VALUES(?,?,?,?,?,?)').run(next,manifest,snapshot,base||null,kind,source);
   const change=this.#db.prepare('UPDATE head SET generation=? WHERE id=1 AND generation IS ?').run(next,base||null);if(change.changes!==1)throw Error('head compare-and-swap failed');
   // Trusted test seam, not an agent API. SIGKILL here tests actual transaction recovery.
   this.#beforeCommit?.();
   this.#db.exec('COMMIT');
   return Object.freeze({generation:next,manifest,snapshot,...(this.#gate?{executable}:{})});
  }catch(e){try{this.#db.exec('ROLLBACK');}catch{}throw e;}
 }
 publish(candidate){
  const c=this.#candidates.get(candidate);if(!c)throw Error('unknown candidate');
  const committed=this.#commit(c.base,c.manifest,c.snapshot,c.kind,null,c.executable);
  // Durable commit is the authority. Local cache activation failure cannot undo it.
  if(this.#mode==='incremental'){
   try{
    let checked=c.cache.checked;
    if(!checked){const revision=c.cache.project.publish(c.cache.candidate);checked={manifest:c.cache.manifest,project:c.cache.project,revision};}
    if(checked.revision.snapshot.id!==c.snapshot)throw Error('local snapshot mismatch');
    this.#warm={manifest:c.manifest,checked};
   }catch{this.#warm=null;this.#stats.cacheFallbacks++;}
  }
  return committed;
 }
 rollback(target,expectedGeneration){generation(expectedGeneration);const p=this.pin(target);return this.#commit(expectedGeneration,p.manifest,p.snapshot,'rollback',target,p.executable);}
}
