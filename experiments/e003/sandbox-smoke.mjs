import fs from 'node:fs';import {spawnSync} from 'node:child_process';import assert from 'node:assert/strict';import path from 'node:path';import {fileURLToPath} from 'node:url';
const dir=path.resolve(process.argv[2]||'e003-out'),judge=fileURLToPath(new URL('./judge-candidate.mjs',import.meta.url));
function check(format,file,status,kind='public',code){const r=spawnSync(process.execPath,[judge,'mix',format,file,kind,...(kind==='holdout'?['123456']:[])],{encoding:'utf8',timeout:40000,maxBuffer:2*1024*1024});assert.equal(r.status,0,r.stderr);const d=JSON.parse(r.stdout);console.log(JSON.stringify({format,expected:status,result:d}));assert.equal(d.status,status);if(code)assert.equal(d.code,code);}
for(const [format,ext] of [['air','air'],['json','json'],['wat','wat'],['rust','rs']])check(format,path.join(dir,'mix.'+ext),'passed','holdout');
const wrong=path.join(dir,'wrong.air');fs.writeFileSync(wrong,'(fn (x k) 0)');check('air',wrong,'failed');
const bad=path.join(dir,'bad.air');fs.writeFileSync(bad,'(fn (x k) (add true k))');check('air',bad,'rejected','public','type');
const wrongSig=path.join(dir,'wrong.wat');fs.writeFileSync(wrongSig,'(module (func (export "run") (param f64 f64) (result f64) f64.const 0))');check('wat',wrongSig,'rejected','public','interface');
const memory=path.join(dir,'memory.wat');fs.writeFileSync(memory,'(module (memory 1) (func (export "run") (param i32 i32) (result i32) i32.const 0))');check('wat',memory,'rejected','public','interface');
const unsafe=path.join(dir,'unsafe.rs');fs.writeFileSync(unsafe,'fn run(x:u32,k:u32)->u32{unsafe{std::ptr::read(&x)} ^ k}');check('rust',unsafe,'rejected','public','compile');

const infiniteWat = path.join(dir, 'infinite.wat');
fs.writeFileSync(infiniteWat, '(module (func (export "run") (param i32 i32) (result i32) (loop (br 0)) i32.const 0))');
check('wat', infiniteWat, 'rejected', 'public', 'timeout');
const infiniteRust = path.join(dir, 'infinite.rs');
fs.writeFileSync(infiniteRust, 'fn run(_:u32,_:u32)->u32 { loop { std::hint::spin_loop(); } }');
check('rust', infiniteRust, 'rejected', 'public', 'timeout');
