// E002b: same arithmetic loop, with static, Wasm table and host-mediated calls.
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
function uleb(n){const a=[];do{const b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return a;}
function sleb(n){const a=[];for(;;){const b=n&127;n>>=7;const done=(n===0&&!(b&64))||(n===-1&&!!(b&64));a.push(b|(done?0:128));if(done)return a;}}
const header=[0,97,115,109,1,0,0,0], sec=(id,b)=>[id,...uleb(b.length),...b], str=s=>[...uleb(s.length),...Buffer.from(s)];
const body=b=>[...uleb(b.length+2),0,...b,0x0b], i32=0x7f;
const type=(params)=>[0x60,...uleb(params.length),...params,1,i32];
const exportFn=(name,index)=>[...str(name),0,...uleb(index)];
const mul=1664525,add=1013904223,X=1234567,K=271828,ITER=500000;
function steps(k,rounds){return Array.from({length:rounds},(_,j)=>k+j*17);}
function ops(k,rounds){const code=[0x20,0];for(const c of steps(k,rounds))code.push(0x41,...sleb(c),0x73,0x41,...sleb(mul),0x6c,0x41,...sleb(add),0x6a);return code;}
function leafModule(start,g,rounds,edit=-1){const exports=[],bodies=[];for(let i=0;i<g;i++){const k=i===0&&edit>=0?1000000+edit:start+i+1;exports.push(...exportFn('f'+i,i));bodies.push(...body(ops(k,rounds)));}return Uint8Array.from([...header,...sec(1,[1,...type([i32])]),...sec(3,[...uleb(g),...Array(g).fill(0)]),...sec(7,[...uleb(g),...exports]),...sec(10,[...uleb(g),...bodies])]);}
function leaf(k,rounds){return Uint8Array.from([...header,...sec(1,[1,...type([i32])]),...sec(3,[1,0]),...sec(7,[1,...exportFn('f',0)]),...sec(10,[1,...body(ops(k,rounds))])]);}
function loopModule(mode,k,rounds){
  const types=[3,...type([i32]),...type([i32,i32,i32]),...type([i32,i32])];
  const imports=mode==='table'?sec(2,[1,...str('host'),...str('table'),1,0x70,0,1]):mode==='host'?sec(2,[1,...str('host'),...str('dispatch'),0,2]):[];
  const call=mode==='static'?[0x10,0]:mode==='host'?[0x20,1,0x10,0]:[0x20,1,0x11,0,0];
  const loop=[0x02,0x40,0x03,0x40,0x20,2,0x45,0x0d,1,0x20,0,...call,0x21,0,0x20,2,0x41,1,0x6b,0x21,2,0x0c,0,0x0b,0x0b,0x20,0];
  const funcs=mode==='static'?[2,0,1]:[1,1], idx=mode==='table'?0:1;
  const codes=mode==='static'?[2,...body(ops(k,rounds)),...body(loop)]:[1,...body(loop)];
  return Uint8Array.from([...header,...sec(1,types),...imports,...sec(3,funcs),...sec(7,[1,...exportFn('run',idx)]),...sec(10,codes)]);
}
function compile(bytes,imports={}){return new WebAssembly.Instance(new WebAssembly.Module(bytes),imports).exports;}
function reference(x,k,rounds){for(let j=0;j<rounds;j++)x=(Math.imul(x^(k+j*17),mul)+add)|0;return x;}
function interpreted(program,x){for(let j=0;j<program.length;j+=2){const operand=program[j+1];switch(program[j]){case 0:x^=operand;break;case 1:x=Math.imul(x,operand);break;case 2:x=(x+operand)|0;break;default:throw Error('invalid opcode');}}return x;}
function ir(k,rounds){return Int32Array.from(steps(k,rounds).flatMap(c=>[0,c,1,mul,2,add]));}
function validate(p){if(p.length%6)throw Error('bad length');for(let i=0;i<p.length;i+=6)if(p[i]!==0||p[i+2]!==1||p[i+4]!==2)throw Error('invalid opcode');}
function summary(a){const s=[...a].sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99].map(q=>['p'+q*100,s[Math.ceil(s.length*q)-1]]));}
function dispatch(rounds){
  const f=compile(leaf(K,rounds)).f, f2=compile(leaf(K+1,rounds)).f;
  const table=new WebAssembly.Table({initial:1,element:'anyfunc'});table.set(0,f);
  const stat=compile(loopModule('static',K,rounds)).run;
  const guest=compile(loopModule('table',K,rounds),{host:{table}}).run;
  const slots=[f];
  const host=compile(loopModule('host',K,rounds),{host:{dispatch:(x,slot)=>slots[slot](x)}}).run;
  // Immutable table slots represent pinned versions. A new snapshot is a new slot, not mutation of a live slot.
  const old=0,newSlot=table.grow(1);table.set(newSlot,f2);slots[newSlot]=f2;
  if(guest(X,old,3)!==reference(reference(reference(X,K,rounds),K,rounds),K,rounds))throw Error('old snapshot mismatch');
  if(guest(X,newSlot,1)!==reference(X,K+1,rounds)||host(X,newSlot,1)!==reference(X,K+1,rounds))throw Error('new snapshot mismatch');
  const p=ir(K,rounds);validate(p);
  const js=(x,slot,n)=>{for(let j=0;j<n;j++)x=reference(x,K,rounds);return x;};
  const interp=(x,slot,n)=>{for(let j=0;j<n;j++)x=interpreted(p,x);return x;};
  const modes=[['static',stat],['table',guest],['host',host],['js',js],['interpreter',interp]];
  const samples=Object.fromEntries(modes.map(([name])=>[name,[]]));const check=js(X,0,ITER);
  for(let r=0;r<7;r++){for(const [name,fn] of modes.slice(r%modes.length).concat(modes.slice(0,r%modes.length))){fn(X,0,10000);const t=performance.now(),result=fn(X,0,ITER),elapsed=performance.now()-t;if(result!==check)throw Error(name+' checksum mismatch');samples[name].push(elapsed*1e6/ITER);}}
  return {rounds,iterations:ITER,batches:7,checksum:check,nsPerCall:Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,summary(v)])),raw:samples};
}
function groupBench(rounds,g){
  const n=1000,WARM=10,SAMPLES=50;
  const initial=Array.from({length:n/g},(_,i)=>leafModule(i*g,g,rounds)), edits=Array.from({length:WARM+SAMPLES},(_,i)=>leafModule(0,g,rounds,i));
  const rss0=process.memoryUsage().rss,t0=performance.now();let active=initial.map(b=>compile(b));const loaded=performance.now();for(let j=0;j<n;j++)if(active[Math.floor(j/g)]['f'+j%g](X)!==reference(X,j+1,rounds))throw Error('initial mismatch');const touched=performance.now();const rssLoaded=process.memoryUsage().rss;
  const p0=Array.from({length:n},(_,i)=>ir(i+1,rounds));for(const p of p0)validate(p);let programs=p0;const programsEdits=Array.from({length:edits.length},(_,i)=>ir(1000000+i,rounds));const raw=[];
  for(let i=0;i<edits.length;i++){const t=performance.now();if(!WebAssembly.validate(edits[i]))throw Error('invalid');const validated=performance.now();const inst=compile(edits[i]);const compiled=performance.now();const next=active.slice();next[0]=inst;active=next;const activated=performance.now();for(let j=0;j<g;j++)if(inst['f'+j](X)!==reference(X,j===0?1000000+i:j+1,rounds))throw Error('updated mismatch');const checked=performance.now();
    const it=performance.now();const p=programsEdits[i];validate(p);const ps=programs.slice();ps[0]=p;programs=ps;const ia=performance.now();if(interpreted(programs[0],X)!==reference(X,1000000+i,rounds))throw Error('interpreter mismatch');const ic=performance.now();
    if(i>=WARM)raw.push({validateMs:validated-t,compileInstantiateMs:compiled-validated,readyMs:activated-t,includingChecksMs:checked-t,interpReadyMs:ia-it,interpIncludingCheckMs:ic-it});
  }
  return {n,g,rounds,warmup:WARM,samples:SAMPLES,initialMs:loaded-t0,initialIncludingChecksMs:touched-t0,rss0,rssLoaded,rssEnd:process.memoryUsage().rss,summary:Object.fromEntries(Object.keys(raw[0]).map(k=>[k,summary(raw.map(r=>r[k]))])),raw};
}
const compilationMode = process.execArgv.includes('--no-wasm-lazy-compilation') ? 'eager' : 'lazy';
const compilationFlag = compilationMode === 'eager' ? '--no-wasm-lazy-compilation' : '--wasm-lazy-compilation';
const args=process.argv.slice(2),env={compilationMode,node:process.version,v8:process.versions.v8,cpu:os.cpus()[0].model,release:os.release(),arch:os.arch()};
if(args[0]==='--dispatch')console.log(JSON.stringify({kind:'dispatch',env,...dispatch(Number(args[1]))}));
else if(args[0]==='--group')console.log(JSON.stringify({kind:'group',env,...groupBench(Number(args[1]),Number(args[2]))}));
else{for(const r of [1,16,128]){for(const a of [['--dispatch',String(r)],...([1,10,100].map(g=>['--group',String(r),String(g)]))]){const result=spawnSync(process.execPath,[compilationFlag,fileURLToPath(import.meta.url),...a],{encoding:'utf8',maxBuffer:10*1024*1024});if(result.status!==0)throw Error(result.stderr||String(result.error));console.log(result.stdout.trim());}}}
