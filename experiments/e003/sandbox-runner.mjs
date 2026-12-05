// Run only inside the isolated candidate container. No task oracle is available here.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';import {spawnSync} from 'node:child_process';import {compile,Rejected} from './ir.mjs';
const fail=(code,message)=>{console.log(JSON.stringify({status:'rejected',code,message:String(message).slice(0,2000)}));process.exit(0);};
let req;try{req=JSON.parse(fs.readFileSync(0,'utf8'));}catch{fail('protocol','invalid input');}
if(!req||typeof req!=='object')fail('protocol','invalid request');
const {format,source,arity,args}=req;if(!['air','json','wat','rust'].includes(format)||typeof source!=='string'||Buffer.byteLength(source)>32768||!Number.isInteger(arity)||arity<0||arity>8||!Array.isArray(args)||args.length<1||args.length>5000||!args.every(a=>Array.isArray(a)&&a.length===arity&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=4294967295)))fail('protocol','invalid request');
// Match Rust's five-second execution budget. A timeout is a candidate rejection,
// while a crashed or malformed worker is infrastructure failure.
function execute(bytes) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('./wasm-execute.mjs', import.meta.url))], {
    input: JSON.stringify({base64: Buffer.from(bytes).toString('base64'), arity, args}),
    encoding: 'utf8',
    timeout: 5000,
    killSignal: 'SIGKILL',
    maxBuffer: 1024 * 1024,
  });
  if (result.error?.code === 'ETIMEDOUT') fail('timeout', 'Wasm execution exceeded 5 seconds');
  if (result.status !== 0) {
    console.log(JSON.stringify({status: 'runner_error'}));
    process.exit(0);
  }
  let response;
  try { response = JSON.parse(result.stdout); } catch {}
  if (response?.status === 'rejected') fail(response.code, response.message);
  if (response?.status !== 'executed' || !Array.isArray(response.values)) {
    console.log(JSON.stringify({status: 'runner_error'}));
    process.exit(0);
  }
  return response.values;
}
let values;
try{
 if(format==='air'||format==='json')values=execute(compile(source,arity,format==='air'?'sexpr':'json').bytes);
 else if(format==='wat'){const {default:factory}=await import('wabt'),wabt=await factory(),w=wabt.parseWat('candidate.wat',source);try{w.resolveNames();w.validate();values=execute(w.toBinary({write_debug_names:false}).buffer);}finally{w.destroy();}}
 else{
  const dir=fs.mkdtempSync('/tmp/anette-candidate-'),rs=dir+'/candidate.rs',exe=dir+'/candidate';
  const wrapper='\nfn main(){ use std::io::{self,BufRead}; for line in io::stdin().lock().lines(){ let line=line.unwrap(); let v:Vec<u32>=line.split_whitespace().map(|x|x.parse().unwrap()).collect(); let r:u32=run('+Array.from({length:arity},(_,i)=>'v['+i+']').join(',')+'); println!("{}",r); }}\n';
  fs.writeFileSync(rs,'#![forbid(unsafe_code)]\n'+source+wrapper);const build=spawnSync('rustc',['--edition=2021','-C','opt-level=0',rs,'-o',exe],{encoding:'utf8',timeout:15000,maxBuffer:1024*1024});if(build.error?.code==='ETIMEDOUT')fail('compile_timeout','Rust compilation exceeded 15 seconds');if(build.status!==0)fail('compile',build.stderr||build.error||'compiler failed');
  const run=spawnSync(exe,[],{input:args.map(a=>a.join(' ')).join('\n')+'\n',encoding:'utf8',timeout:5000,maxBuffer:1024*1024});if(run.error?.code==='ETIMEDOUT')fail('timeout','Rust execution exceeded 5 seconds');if(run.status!==0)fail('execute',run.stderr||run.error||'program failed');const lines=run.stdout.trim().split('\n');if(lines.length!==args.length||lines.some(s=>!/^\d+$/.test(s)||Number(s)>4294967295))fail('protocol','invalid candidate result stream');values=lines.map(Number);
 }
}catch(e){fail(e instanceof Rejected?e.code:'invalid',e.message);}
console.log(JSON.stringify({status:'executed',values}));
