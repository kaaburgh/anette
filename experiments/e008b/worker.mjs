import {MerkleProject} from '../e006d/merkle-project.mjs';import {req} from './fixture.mjs';
const [r,mode,id]=process.argv.slice(2),p=new MerkleProject(r,{executable:'transactional-multi-components',beforeStateCommit:mode==='inside'?()=>process.kill(process.pid,'SIGKILL'):undefined}),pin=p.pin(),s=p.stateSession(pin,{read:[],invoke:['move']});
if(mode==='compete'){process.send({kind:'ready'});process.once('message',()=>{try{const result=s.invoke(pin,req(id,[0,0]));process.send({kind:'result',result},()=>{p.close();process.disconnect();});}catch(e){process.send({kind:'error',code:e.code||'error'},()=>{p.close();process.disconnect();});}});}
else{s.invoke(pin,req(id,[0,0]));if(mode==='after')process.kill(process.pid,'SIGKILL');throw Error('expected crash');}
