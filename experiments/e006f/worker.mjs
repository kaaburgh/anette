import {MerkleProject} from '../e006d/merkle-project.mjs';import {edit} from '../e006/fixtures.mjs';
const [root,phase]=process.argv.slice(2),p=new MerkleProject(root,{executable:true,beforeCommit:phase==='inside'?()=>process.kill(process.pid,'SIGKILL'):undefined});
p.publish(p.stage(p.pin(),[edit(100)]));if(phase==='after')process.kill(process.pid,'SIGKILL');throw Error('expected crash');
