import { readFileSync } from 'node:fs';
import { run, one, tx } from './persistence/index.js';
import { id, requireThat } from './security.js';
import { saveReport } from './workflow.js';

export async function newDemo() {
  return tx(async()=>{
    const space=id('LAB');
    await run('INSERT INTO workspaces VALUES(?,1)',space);
    for(const [role,name] of [['owner','Alex Morgan'],['finder','Sam Rivera'],['challenger','Taylor Lane'],['custodian','Jordan Lee']]) {
      await run('INSERT INTO users VALUES(?,?,?,?,NULL,NULL)',id('USR'),space,name,role);
    }
    return one("SELECT * FROM users WHERE space=? AND role='owner'",space);
  });
}
const image=name=>'data:image/jpeg;base64,'+readFileSync(new URL('../public/assets/'+name+'.jpg',import.meta.url)).toString('base64');
export async function fixture(user,kind) {
  requireThat(user.space!=='live','Fixture access requires a demo workspace.',403);
  requireThat(['lost','found'].includes(kind),'Unknown fixture.');
  requireThat(user.role===(kind==='lost'?'owner':'finder'),'Switch to the indicated demo role.',403);
  const title='Graphite wireless earbuds';
  const prior=await one('SELECT id FROM reports WHERE space=? AND kind=? AND title=?',user.space,kind,title);
  if(prior) return {id:prior.id};
  const base={title,kind,description:'Matte black wireless earbuds in a rounded charging case with a diagonal scratch near the USB-C port.',features:{category:'Electronics',colour:'Graphite black',material:'Matte polymer',shape:'Rounded charging case',markings:'Diagonal scratch near charging port'},area:kind==='lost'?'North Library':'Library Plaza',occurred:'2026-12-08T'+(kind==='lost'?'09:20':'09:45')+':00Z',image:image(kind==='lost'?'sample':'found')};
  if(kind==='found') {
    await saveReport(user,{...base,title:'Black case with wrist loop',description:'Black wireless charging case with a red fabric wrist loop and smooth shell.',area:'South Gate',features:{...base.features,markings:'Smooth shell',accessories:'Red wrist loop'},image:image('alternate'),private:{accessory:'Red braided wrist loop'}},null,true);
    base.private={marking:'Blue comet beneath removable insert',damage:'Small crescent nick inside left hinge'};
    base.privatePhoto=null;
  }
  return saveReport(user,base,null,true);
}
export function memory(user,field) {
  requireThat(user.space!=='live' && ['owner','challenger'].includes(user.role),'Fixture unavailable.',403);
  if(user.role==='challenger') return {answer:'I remember a white star on the lid.'};
  return {answer:field==='marking'?'Blue comet beneath removable insert':'Small crescent nick inside left hinge',photo:image('sample')};
}
