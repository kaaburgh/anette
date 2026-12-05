import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const args=process.argv.slice(2), modes=[[10,1],[100,1],[100,10],[1000,1],[1000,10],[1000,100]];
// Explicitly propagate the engine configuration to each clean measurement process.
const compilationMode = process.execArgv.includes('--no-wasm-lazy-compilation') ? 'eager' : 'lazy';
const compilationFlag = compilationMode === 'eager' ? '--no-wasm-lazy-compilation' : '--wasm-lazy-compilation';
const WARM=20, SAMPLES=100, X=1234567;
function uleb(n){const a=[];do{const b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return a;}
function sleb(n){const a=[];for(;;){const b=n&127;n>>=7;const done=(n===0&&!(b&64))||(n===-1&&!!(b&64));a.push(b|(done?0:128));if(done)return a;}}
const sec=(id,b)=>[id,...uleb(b.length),...b], str=s=>[...uleb(s.length),...Buffer.from(s)], head=[0,97,115,109,1,0,0,0], ty=[1,0x60,1,0x7f,1,0x7f];
const body=b=>[...uleb(b.length+2),0,...b,0x0b];
function moduleBytes(start,g,edit=-1){const exports=[],bodies=[];for(let i=0;i<g;i++){const k=i===0&&edit>=0?1000000+edit:start+i+1;exports.push(...str('f'+i),0,...uleb(i));bodies.push(...body([0x20,0,0x41,...sleb(k),0x73,0x41,...sleb(1664525),0x6c,0x41,...sleb(1013904223),0x6a]));}return Uint8Array.from([...head,...sec(1,ty),...sec(3,[...uleb(g),...Array(g).fill(0)]),...sec(7,[...uleb(g),...exports]),...sec(10,[...uleb(g),...bodies])]);}
function callerBytes(){return Uint8Array.from([...head,...sec(1,ty),...sec(2,[1,...str('host'),...str('dispatch'),0,0]),...sec(3,[1,0]),...sec(7,[1,...str('run'),0,1]),...sec(10,[1,...body([0x20,0,0x10,0])])]);}
const expected=(x,k)=>(Math.imul(x^k,1664525)+1013904223)|0;
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
function measure(n,g){const initial=Array.from({length:n/g},(_,i)=>moduleBytes(i*g,g)), edits=Array.from({length:WARM+SAMPLES},(_,i)=>moduleBytes(0,g,i));const rss0=process.memoryUsage().rss,t0=performance.now();let active=initial.map(bytes=>new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports);const initialMs=performance.now()-t0;for(let i=0;i<n;i++)if(active[Math.floor(i/g)]['f'+i%g](X)!==expected(X,i+1))throw Error('initial mismatch');const rssLoaded=process.memoryUsage().rss;const caller=new WebAssembly.Instance(new WebAssembly.Module(callerBytes()),{host:{dispatch:x=>active[0].f0(x)}}).exports.run;const raw=[];
for(let i=0;i<edits.length;i++){const t=performance.now();const ok=WebAssembly.validate(edits[i]);const v=performance.now();if(!ok)throw Error('invalid fixture');const mod=new WebAssembly.Module(edits[i]);const c=performance.now();const inst=new WebAssembly.Instance(mod).exports;const ins=performance.now();const next=active.slice();next[0]=inst;active=next;const a=performance.now();if(caller(X)!==expected(X,1000000+i))throw Error('changed mismatch');for(let j=1;j<g;j++)if(inst['f'+j](X)!==expected(X,j+1))throw Error('group mismatch');const end=performance.now();if(i>=WARM)raw.push({validateMs:v-t,compileMs:c-v,instantiateMs:ins-c,activateMs:a-ins,readyMs:a-t,firstChecksMs:end-a,includingChecksMs:end-t});}
const iterations=200000;function throughput(fn){let x=X;for(let i=0;i<10000;i++)x=fn(x);const t=performance.now();for(let i=0;i<iterations;i++)x=fn(x);return {nsPerCall:(performance.now()-t)*1e6/iterations,checksum:x};}const direct=[],indirect=[];for(let i=0;i<7;i++){const d=throughput(active[0].f0),h=throughput(caller);if(d.checksum!==h.checksum)throw Error('dispatch mismatch');direct.push(d.nsPerCall);indirect.push(h.nsPerCall);}
return {engine:'v8-'+compilationMode,compilationMode,node:process.version,v8:process.versions.v8,cpu:os.cpus()[0].model,os:os.platform(),release:os.release(),arch:os.arch(),n,g,modules:n/g,warmup:WARM,samples:SAMPLES,initialMs,rss0,rssLoaded,rssEnd:process.memoryUsage().rss,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,summary(raw.map(r=>r[k]))])),directNs:summary(direct),guestHostGuestNs:summary(indirect),raw};}
if(args[0]==='--emit'){const root=args[1];fs.mkdirSync(root,{recursive:true});fs.writeFileSync(path.join(root,'caller.wasm'),callerBytes());for(const [n,g] of modes){const dir=path.join(root,`${n}-${g}`);fs.mkdirSync(dir,{recursive:true});for(let i=0;i<n/g;i++)fs.writeFileSync(path.join(dir,`initial-${i}.wasm`),moduleBytes(i*g,g));for(let i=0;i<WARM+SAMPLES;i++)fs.writeFileSync(path.join(dir,`edit-${i}.wasm`),moduleBytes(0,g,i));}}
else if(args[0]==='--one'){console.log(JSON.stringify(measure(Number(args[1]),Number(args[2]))));}
else{for(const [n,g] of modes){const r=spawnSync(process.execPath,[compilationFlag,fileURLToPath(import.meta.url),'--one',String(n),String(g)],{encoding:'utf8',maxBuffer:10*1024*1024});if(r.status!==0)throw Error(r.stderr||String(r.error));console.log(r.stdout.trim());}}
