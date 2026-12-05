// Run only inside the isolated candidate container. No task oracle is available here.
import fs from 'node:fs';import {spawnSync} from 'node:child_process';import {compile,Rejected} from './ir.mjs';
const fail=(code,message)=>{console.log(JSON.stringify({status:'rejected',code,message:String(message).slice(0,2000)}));process.exit(0);};
let req;try{req=JSON.parse(fs.readFileSync(0,'utf8'));}catch{fail('protocol','invalid input');}
if(!req||typeof req!=='object')fail('protocol','invalid request');
const {format,source,arity,args}=req;if(!['air','json','wat','rust'].includes(format)||typeof source!=='string'||Buffer.byteLength(source)>32768||!Number.isInteger(arity)||arity<0||arity>8||!Array.isArray(args)||args.length<1||args.length>5000||!args.every(a=>Array.isArray(a)&&a.length===arity&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=4294967295)))fail('protocol','invalid request');
function checkSignature(bytes){
  // Validated core Wasm only; inspect the exported function's actual type, not JS arity.
  let p=8,types=[],funcs=[],exportIndex=-1;
  function u(){let v=0,shift=0;for(let i=0;i<5;i++){if(p>=bytes.length)fail('interface','truncated integer');const b=bytes[p++];v+=(b&127)*2**shift;if(!(b&128))return v;shift+=7;}fail('interface','invalid integer');}
  function vec(){const n=u(),a=[];if(n>bytes.length-p)fail('interface','truncated type');for(let i=0;i<n;i++)a.push(bytes[p++]);return a;}
  while(p<bytes.length){const id=bytes[p++],len=u(),end=p+len;if(end>bytes.length)fail('interface','truncated section');if(![0,1,3,7,10].includes(id))fail('interface','forbidden Wasm section '+id);
    if(id===1){const n=u();for(let i=0;i<n;i++){if(bytes[p++]!==0x60)fail('interface','unsupported type');types.push([vec(),vec()]);}}
    else if(id===3){const n=u();for(let i=0;i<n;i++)funcs.push(u());}
    else if(id===7){const n=u();if(n!==1)fail('interface','expected one export');const name=Buffer.from(vec()).toString('utf8');if(name!=='run'||bytes[p++]!==0)fail('interface','expected run function');exportIndex=u();}
    if(p>end)fail('interface','invalid section');p=end;
  }
  const t=types[funcs[exportIndex]];if(!t||t[0].length!==arity||t[0].some(x=>x!==0x7f)||t[1].length!==1||t[1][0]!==0x7f)fail('interface','expected exact i32 signature');
}
function execute(bytes){const m=new WebAssembly.Module(bytes);checkSignature(bytes);if(WebAssembly.Module.imports(m).length||JSON.stringify(WebAssembly.Module.exports(m))!==JSON.stringify([{name:'run',kind:'function'}]))fail('interface','unexpected imports or exports');const f=new WebAssembly.Instance(m).exports.run;if(f.length!==arity)fail('interface','wrong arity');return args.map(a=>{const x=f(...a);if(typeof x!=='number'||!Number.isInteger(x)||x< -2147483648||x>2147483647)fail('interface','expected i32 result');return x>>>0;});}
let values;
try{
 if(format==='air'||format==='json')values=execute(compile(source,arity,format==='air'?'sexpr':'json').bytes);
 else if(format==='wat'){const {default:factory}=await import('wabt'),wabt=await factory(),w=wabt.parseWat('candidate.wat',source);try{w.resolveNames();w.validate();values=execute(w.toBinary({write_debug_names:false}).buffer);}finally{w.destroy();}}
 else{
  const dir=fs.mkdtempSync('/tmp/anette-candidate-'),rs=dir+'/candidate.rs',exe=dir+'/candidate';
  const wrapper='\nfn main(){ use std::io::{self,BufRead}; for line in io::stdin().lock().lines(){ let line=line.unwrap(); let v:Vec<u32>=line.split_whitespace().map(|x|x.parse().unwrap()).collect(); let r:u32=run('+Array.from({length:arity},(_,i)=>'v['+i+']').join(',')+'); println!("{}",r); }}\n';
  fs.writeFileSync(rs,'#![forbid(unsafe_code)]\n'+source+wrapper);const build=spawnSync('rustc',['--edition=2021','-C','opt-level=0',rs,'-o',exe],{encoding:'utf8',timeout:15000,maxBuffer:1024*1024});if(build.status!==0)fail('compile',build.stderr||build.error||'compiler failed');
  const run=spawnSync(exe,[],{input:args.map(a=>a.join(' ')).join('\n')+'\n',encoding:'utf8',timeout:5000,maxBuffer:1024*1024});if(run.status!==0)fail('execute',run.stderr||run.error||'program failed');const lines=run.stdout.trim().split('\n');if(lines.length!==args.length||lines.some(s=>!/^\d+$/.test(s)||Number(s)>4294967295))fail('protocol','invalid candidate result stream');values=lines.map(Number);
 }
}catch(e){fail(e instanceof Rejected?e.code:'invalid',e.message);}
console.log(JSON.stringify({status:'executed',values}));
