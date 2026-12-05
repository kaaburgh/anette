import {MerkleProject} from './merkle-project.mjs';import {edit} from '../e006/fixtures.mjs';
const [root,mode,k]=process.argv.slice(2),p=new MerkleProject(root,{beforeCommit:mode==='inside'?()=>process.kill(process.pid,'SIGKILL'):undefined});
const c=p.stage(p.pin(1),[edit(Number(k))]);
if(mode==='compete'){
 process.send({kind:'ready'});process.once('message',()=>{try{const r=p.publish(c);process.send({kind:'result',newObjects:r.newObjects},()=>{p.close();process.disconnect();});}catch(e){process.send({kind:'error',code:e.code||'error'},()=>{p.close();process.disconnect();});}});
}else{p.publish(c);if(mode==='after')process.kill(process.pid,'SIGKILL');throw Error('expected crash');}
