import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {MerkleProject} from '../e006d/merkle-project.mjs';import {sharedFixture,oracles} from '../e007j/shared-fixture.mjs';import {sumEdit} from '../e007j/fixtures.mjs';import {CAP} from '../e007f/slice.mjs';import {data} from '../e007f/tasks.mjs';import {optimizationKey} from './optimized.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-optimized-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function init(r,options={}){const p=new MerkleProject(r,{executable:'typed-optimized-components',...options}),f=sharedFixture();p.publish(p.bootstrap(f.nodes,f.certificates));return p;}
function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';return JSON.stringify(x);}
test('actual optimized execution, staged fallback, old pin, equivalent edit, cold restore and rollback',t=>{
 const r=root(t);let builds=0;const p=init(r,{beforeOptimize:()=>builds++}),old=p.pin(),a=p.optimizedArtifact(old,'process'),b=p.optimizedArtifact(old,'odd'),storage=p.storage();
 assert.equal(builds,1);assert.equal(p.optimizedArtifact(old,'double'),null);assert.notEqual(a.key,b.key);assert.notEqual(a.ref,b.ref);
 const c=p.stage(old,[sumEdit()]);assert.equal(builds,1);assert.equal(p.head(),1);assert.deepEqual(p.storage(),storage);
 const v=p.publish(c),pin=p.pin();assert.equal(builds,1);assert.deepEqual(p.optimizedArtifact(pin,'process'),a);assert.deepEqual(p.optimizedArtifact(pin,'odd'),b);assert.equal(v.generation,2);
 for(const q of [old,pin])for(const n of [0,1,16,17,4096,CAP]){
  const input=data(n,123);for(const param of [-2147483648,-1,0,1,2147483647])for(const id of ['process','odd','double','single']){
   const expected=oracles[id](Array.from(input),param),actual=p.runOptimized(q,id,input,param);
   assert.deepEqual(actual instanceof Int32Array?Array.from(actual):actual,expected);
  }
 }
 assert.throws(()=>p.runOptimized({...pin},'odd',new Int32Array(),0),/unknown pinned/);
 p.close();assert.throws(()=>new MerkleProject(r,{executable:'typed-shared-components'}),/policy\/version/);
 const q=new MerkleProject(r,{executable:'typed-optimized-components'});t.after(()=>q.close());assert.equal(q.pin().root,v.root);assert.deepEqual(q.optimizedArtifact(q.pin(),'process'),a);assert.equal(q.runOptimized(q.pin(),'process',new Int32Array([1,2,-1]),1),5);
 q.rollback(1,2);assert.equal(q.pin().root,old.root);assert.deepEqual(q.optimizedArtifact(q.pin(),'odd'),b);q.audit();
});
test('optimization key includes requirements and acceptance examples but not equivalent callee implementation',()=>{
 const f=sharedFixture(),map=new Map(f.nodes.map(n=>[n.id,n])),read=id=>map.get(id),n=read('process'),key=optimizationKey(n,read);
 map.set('sum',{...read('sum'),implementation:sumEdit().implementation});
 assert.equal(optimizationKey(n,read),key);
 assert.notEqual(optimizationKey({...n,tests:[...n.tests,{args:[[1],0],expected:1}]},read),key);
 map.set('sum',{...read('sum'),contract:{...read('sum').contract,maxLength:32}});assert.notEqual(optimizationKey(n,read),key);
});
test('optimization failure cannot publish or persist partial artifacts',t=>{
 const r=root(t),p=new MerkleProject(r,{executable:'typed-optimized-components',beforeOptimize:()=>{throw Error('injected optimizer failure');}}),f=sharedFixture();t.after(()=>p.close());assert.throws(()=>p.bootstrap(f.nodes,f.certificates),/injected/);assert.equal(p.head(),0);assert.deepEqual(p.storage(),{objects:0,bytes:0});
});
test('invalid edit cannot exploit existing optimized kernel',t=>{
 const p=init(root(t));t.after(()=>p.close());const old=p.pin(),before=p.storage();
 assert.throws(()=>p.stage(old,[{...sumEdit(),implementation:{init:0,step:0}}]),e=>e.code==='postcondition');assert.equal(p.head(),1);assert.deepEqual(p.storage(),before);
});
for(const attack of ['wrong-binary','missing','wrong-key','extra'])test('cold audit rejects rehashed optimized '+attack,t=>{
 const r=root(t),p=init(r),old=p.pin();p.close();const db=new DatabaseSync(path.join(r,'merkle.sqlite'));
 const read=h=>JSON.parse(Buffer.from(db.prepare('SELECT payload FROM objects WHERE digest=?').get(h).payload).toString());
 const put=o=>{const b=Buffer.from(canonical(o)),h=createHash('sha256').update(b).digest('hex');db.prepare('INSERT OR IGNORE INTO objects VALUES(?,?)').run(h,b);return h;};
 const rootObj=read(old.root),index=read(rootObj.optimized),odd=index.entries.find(e=>e.id==='odd'),process=index.entries.find(e=>e.id==='process');
 if(attack==='wrong-binary'){const a=read(process.ref),b=read(odd.ref);a.bytes=b.bytes;a.binaryDigest=b.binaryDigest;process.ref=put(a);}
 if(attack==='missing')index.entries=index.entries.filter(e=>e.id!=='process');
 if(attack==='wrong-key')process.key='0'.repeat(64);
 if(attack==='extra')index.entries.unshift({...odd,id:'extra'});
 rootObj.optimized=put(index);db.prepare('UPDATE revisions SET root=? WHERE generation=1').run(put(rootObj));db.close();
 const q=new MerkleProject(r,{executable:'typed-optimized-components'});t.after(()=>q.close());assert.throws(()=>q.pin(1));assert.throws(()=>q.audit(1));
});
for(const phase of ['inside','after'])test('optimized bootstrap SIGKILL '+phase+' transaction',t=>{
 const r=root(t),worker=fileURLToPath(new URL('./worker.mjs',import.meta.url));
 const w=spawnSync(process.execPath,[worker,r,phase],{timeout:30000,encoding:'utf8'});assert.equal(w.signal,'SIGKILL',w.stderr);
 const q=new MerkleProject(r,{executable:'typed-optimized-components'});t.after(()=>q.close());assert.equal(q.head(),phase==='inside'?0:1);
 if(phase==='inside')assert.deepEqual(q.storage(),{objects:0,bytes:0});else{assert.ok(q.optimizedArtifact(q.pin(),'process'));assert.equal(q.runOptimized(q.pin(),'process',new Int32Array([1,2,-1]),1),5);q.audit();}
});
