import {DurableProject} from './durable.mjs';import {edit} from './fixtures.mjs';
const [root,mode,k]=process.argv.slice(2);
const p=new DurableProject(root,{beforeCommit:mode==='crash-in-tx'?()=>process.kill(process.pid,'SIGKILL'):undefined});
try{
 const pin=p.pin(1),candidate=p.stage(pin,[edit(Number(k))]);process.send({kind:'ready',manifest:candidate.manifest});
 process.once('message',m=>{
  if(m!=='go')throw Error('unexpected command');
  try{const r=p.publish(candidate);if(mode==='crash-after')process.kill(process.pid,'SIGKILL');process.send({kind:'result',generation:r.generation,manifest:r.manifest},()=>{p.close();process.disconnect();});}
  catch(e){process.send({kind:'error',code:e.code||'error',message:e.message},()=>{p.close();process.disconnect();});}
 });
}catch(e){process.send({kind:'fatal',message:e.message},()=>{p.close();process.disconnect();});}
