import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {MerkleProject} from '../e006d/merkle-project.mjs';import {fixture,edit,id} from '../e006/fixtures.mjs';import {Conflict} from '../e006/durable.mjs';
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'anette-merkle-gate-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
function init(r,options={}){const p=new MerkleProject(r,{executable:true,...options}),f=fixture(20,5);p.publish(p.bootstrap(f.nodes,f.certificates));return p;}
function run(p,pin){const b=p.executableArtifact(pin);return new WebAssembly.Instance(new WebAssembly.Module(b)).exports[id(1)](5);}
test('gated Merkle publication, exact binary identity, old pin, restart and rollback',t=>{
 const r=root(t),p=init(r),old=p.pin(),a=p.stage(old,[edit(100)]),b=p.stage(old,[edit(101)]);assert.equal(p.head(),1);assert.equal(run(p,old),6);
 const v2=p.publish(a),pin=p.pin();assert.notEqual(pin.executable,old.executable);assert.equal(v2.executable,pin.executable);assert.equal(run(p,pin),6);assert.equal(run(p,old),6);assert.throws(()=>p.publish(b),e=>e instanceof Conflict);
 const bytes=p.executableArtifact(pin);p.close();assert.throws(()=>new MerkleProject(r),/policy\/version/);
 const q=new MerkleProject(r,{executable:true});t.after(()=>q.close());assert.deepEqual(q.executableArtifact(q.pin()),bytes);assert.equal(run(q,q.pin()),6);const rb=q.rollback(1,2);assert.equal(rb.executable,old.executable);assert.equal(q.pin().root,old.root);assert.equal(q.head(),3);
});
test('failed executable preparation leaves no new committed objects or head',t=>{
 const r=root(t);let fail=false;const p=init(r,{beforeExecutable:()=>{if(fail)throw Error('injected preparation failure');}});t.after(()=>p.close());const old=p.pin(),s=p.storage();fail=true;
 assert.throws(()=>p.stage(old,[edit(100)]),/injected preparation/);assert.deepEqual(p.storage(),s);assert.equal(p.head(),1);assert.equal(run(p,old),6);
});
test('valid wrong artifact substituted under a new valid root fails exact translation validation',t=>{
 const r=root(t),p=init(r),old=p.pin(),v2=p.publish(p.stage(old,[edit(100)]));p.close();
 const db=new DatabaseSync(path.join(r,'merkle.sqlite')),record=JSON.parse(Buffer.from(db.prepare('SELECT payload FROM objects WHERE digest=?').get(v2.root).payload).toString());
 record.executable=old.executable;const bytes=Buffer.from(JSON.stringify(record)),newRoot=createHash('sha256').update(bytes).digest('hex');
 db.prepare('INSERT INTO objects VALUES(?,?)').run(newRoot,bytes);db.prepare('UPDATE revisions SET root=? WHERE generation=2').run(newRoot);db.close();
 const q=new MerkleProject(r,{executable:true});t.after(()=>q.close());assert.throws(()=>q.pin(2));assert.equal(run(q,q.pin(1)),6);
});
test('ungated schema cannot silently enable or bypass gate',t=>{
 const r=root(t),p=new MerkleProject(r);p.close();assert.throws(()=>new MerkleProject(r,{executable:true}),/policy\/version/);
});
for(const phase of ['inside','after'])test('gated Merkle SIGKILL '+phase+' transaction',t=>{
 const r=root(t),p=init(r),old=p.pin(),s=p.storage();p.close();
 const w=spawnSync(process.execPath,[fileURLToPath(new URL('./worker.mjs',import.meta.url)),r,phase],{timeout:30000,encoding:'utf8'});assert.equal(w.signal,'SIGKILL',w.stderr);
 const q=new MerkleProject(r,{executable:true});t.after(()=>q.close());const g=phase==='inside'?1:2;assert.equal(q.head(),g);assert.equal(run(q,q.pin()),6);assert.equal(q.pin().executable===old.executable,g===1);if(g===1)assert.deepEqual(q.storage(),s);q.audit();
});
