import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawn} from 'node:child_process';import {DiskCAS} from './disk-cas.mjs';
function temp(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'anette-cas-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
test('reopen, deduplication, immutable copies, corruption fails closed',t=>{
 const root=temp(t),a=new DiskCAS(root),buf=Buffer.from('artifact'),id=a.put(buf);buf[0]=0;
 const b=new DiskCAS(root);assert.equal(b.get(id).toString(),'artifact');assert.equal(b.put('artifact'),id);assert.deepEqual(fs.readdirSync(root),[id]);
 const read=b.get(id);read[0]=0;assert.equal(a.get(id).toString(),'artifact');assert.throws(()=>b.get('../escape'),/digest/);
 assert.throws(()=>b.get('0'.repeat(64)),/ENOENT/);fs.writeFileSync(path.join(root,id),'wrong');assert.throws(()=>b.get(id),/corruption/);assert.throws(()=>b.put('artifact'),/corruption/);assert.equal(fs.readFileSync(path.join(root,id),'utf8'),'wrong');
});
test('concurrent identical puts from independent processes publish exactly one blob',async t=>{
 const root=temp(t),url=new URL('./disk-cas.mjs',import.meta.url).href,code='import {DiskCAS} from '+JSON.stringify(url)+'; console.log(new DiskCAS(process.argv[1]).put("shared"));';
 const results=await Promise.all(Array.from({length:8},()=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,['--input-type=module','-e',code,root]);let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);p.on('error',reject);p.on('close',c=>c===0?resolve(out.trim()):reject(Error(err)));})));
 assert.equal(new Set(results).size,1);assert.deepEqual(fs.readdirSync(root),[results[0]]);assert.equal(new DiskCAS(root).get(results[0]).toString(),'shared');
});
