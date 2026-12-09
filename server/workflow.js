import { randomBytes } from 'node:crypto';
import { one, all, run, tx, engine } from './persistence/index.js';
import { id, now, seal, unseal, digest, requireThat } from './security.js';
import { featureNames, areas, event, hermes, matchReport, oracleQuestions, oracleAnswer, sentinel, prompts,questionText } from './agents.js';
import { jpeg } from './photos.js';

export function string(value,max=240) {
  requireThat(value===undefined || value===null || typeof value==='string','Expected a text value.');
  requireThat(!value || !value.includes('\0'),'Invalid control character.');
  const clean=(value||'').trim();
  requireThat(clean.length<=max,'Please shorten the text.');
  return clean;
}
export async function reportFor(user,reportId) {
  const row=await one('SELECT * FROM reports WHERE space=? AND id=?',user.space,reportId);
  requireThat(row,'Report unavailable.',404);
  return row;
}
export async function matchFor(user,matchId) {
  const row=await one('SELECT m.* FROM matches m JOIN reports r ON r.id=m.found WHERE r.space=? AND m.id=?',user.space,matchId);
  requireThat(row,'Match unavailable.',404);
  return {...row,detail:JSON.parse(row.detail)};
}
export async function saveReport(user,data,existing=null,seed=false) {
  const requestId=existing?null:string(data.requestId,80);
  if(requestId){
    const saved=await one('SELECT report AS id FROM submissions WHERE author=? AND request=?',user.id,requestId);
    if(saved)return saved;
  }
  const kind=existing?.kind || data.kind;
  if(existing) requireThat(existing.author===user.id && existing.status==='open','Only the reporting account can edit an open report.',403);
  requireThat(['lost','found'].includes(kind),'Choose lost or found.');
  const title=string(data.title,90), description=string(data.description,1800);
  requireThat(title.length>=3 && description.length>=8,'Add a title and a description of at least eight characters.');
  const features=Object.fromEntries(featureNames.map(name=>[name,string(data.features?.[name],250)]).filter(([,value])=>value));
  requireThat(features.category,'Choose an object category.');
  const area=string(data.area,100);
  let coordinates=user.space!=='live' && Object.hasOwn(areas,area)?areas[area]:[null,null];
  if(data.lat!=null && data.lat!=='' || data.lon!=null && data.lon!==''){
    requireThat([data.lat,data.lon].every(value=>value!=='' && value!=null && Number.isFinite(Number(value))) && Math.abs(Number(data.lat))<=90 && Math.abs(Number(data.lon))<=180,'Enter a valid latitude and longitude pair.');
    coordinates=[Number(data.lat),Number(data.lon)].map(value=>Math.round(value*100)/100);
  }
  let occurred=string(data.occurred,40)||null;
  if(occurred) {requireThat(Number.isFinite(Date.parse(occurred)),'Invalid observation time.'); occurred=new Date(occurred).toISOString();}
  const publicImage=jpeg(data.image);
  const reportId=existing?.id||id('ECHO');
  const previous=existing?unseal((await one('SELECT sealed FROM evidence WHERE report=?',reportId)).sealed):{};
  const locked={...previous};
  for(const field of Object.keys(prompts)) {
    if(data.private?.[field]!==undefined && data.private[field]!=='') locked[field]=string(data.private[field],300);
  }
  if(data.privatePhoto) locked.photo=jpeg(data.privatePhoto);
  let origin=seed?'Illustrative fixture · seeded observations':'Reporter-confirmed observations';
  if(existing && !publicImage)origin=(await one('SELECT origin FROM dna WHERE report=?',existing.id)).origin;
  if(publicImage && data.scanReceipt){
    let scan;
    try{scan=unseal(string(data.scanReceipt,2000));}catch{scan=null;}
    if(scan?.type==='public-scan' && scan.user===user.id && scan.hash===digest(publicImage))origin=scan.origin;
  }
  return tx(async()=>{
    if(existing) {
      const lock=engine==='postgres'?' FOR UPDATE':'';
      const current=await one('SELECT * FROM reports WHERE id=? AND space=?'+lock,reportId,user.space);
      requireThat(current && current.author===user.id && current.status==='open','Only the reporting account can edit an open report.',403);
      requireThat(!await one('SELECT c.id FROM claims c JOIN matches m ON m.id=c.match WHERE m.found=? OR m.lost=?',reportId,reportId),'This report is under ownership review.',409);
      await run("DELETE FROM notices WHERE target IN (SELECT 'case/' || id FROM matches WHERE found=? OR lost=?)",reportId,reportId);
      await run('DELETE FROM matches WHERE found=? OR lost=?',reportId,reportId);
      await run('UPDATE reports SET title=?,description=?,area=?,lat=?,lon=?,occurred=?,image=COALESCE(?,image) WHERE id=?',title,description,area,...coordinates,occurred,publicImage?Buffer.from(publicImage.split(',')[1],'base64'):null,reportId);
    } else {
      if(requestId){
        if(engine==='postgres')await one('SELECT pg_advisory_xact_lock(hashtext(?))',user.id+':'+requestId);
        const prior=await one('SELECT report AS id FROM submissions WHERE author=? AND request=?',user.id,requestId);
        if(prior)return prior;
      }
      await run('INSERT INTO reports VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',reportId,user.space,user.id,kind,title,description,area,...coordinates,occurred,now(),publicImage?Buffer.from(publicImage.split(',')[1],'base64'):null,'open');
    }
    await run('INSERT INTO dna VALUES(?,?,?) ON CONFLICT(report) DO UPDATE SET features=excluded.features,origin=excluded.origin',reportId,JSON.stringify(features),origin);
    await run('INSERT INTO evidence VALUES(?,?) ON CONFLICT(report) DO UPDATE SET sealed=excluded.sealed',reportId,seal(locked));
    if(requestId)await run('INSERT INTO submissions VALUES(?,?,?)',user.id,requestId,reportId);
    await event(user.space,'SPECTRE',reportId,'complete',origin);
    await matchReport(reportId);
    return {id:reportId};
  });
}
export async function startClaim(user,matchId) {
  const match=await matchFor(user,matchId),found=await reportFor(user,match.found),lost=await reportFor(user,match.lost);
  requireThat(found.author!==user.id && user.role!=='custodian','Use a claimant account.',403);
  requireThat(found.status==='open' && lost.status==='open','This investigation has already been approved.',409);
  const prior=await one('SELECT id FROM claims WHERE found=? AND claimant=?',found.id,user.id);
  if(prior) return {id:prior.id};
  const sealed=(await one('SELECT sealed FROM evidence WHERE report=?',found.id)).sealed;
  const plan=await oracleQuestions(unseal(sealed),user.space!=='live');
  const fields=plan.fields;
  const claim=id('CLM');
  return tx(async()=>{
    if(engine==='postgres')await all('SELECT id FROM reports WHERE id IN (?,?) ORDER BY id FOR UPDATE',lost.id,found.id);
    const concurrent=await one('SELECT id FROM claims WHERE found=? AND claimant=?',found.id,user.id);
    if(concurrent)return {id:concurrent.id};
    const evidence=await one('SELECT sealed FROM evidence WHERE report=?',found.id);
    const available=await one("SELECT count(*) AS count FROM reports WHERE id IN (?,?) AND status='open'",lost.id,found.id);
    requireThat(evidence?.sealed===sealed && Number(available.count)===2 && await one('SELECT id FROM matches WHERE id=?',match.id),'Report changed. Reopen the match.',409);
    await run('INSERT INTO claims (id,found,match,claimant,assessment,score,flags,created) VALUES(?,?,?,?,?,?,?,?)',claim,found.id,match.id,user.id,fields.length?'Awaiting response':'Human review required',null,'[]',now());
    await run('INSERT INTO verification VALUES(?,0,?,?,NULL)',claim,seal([]),JSON.stringify(fields));
    await event(user.space,'ORACLE',claim,plan.fallback?'fallback':'complete',fields.length?plan.source:'No locked characteristics available');
    await hermes(user.id,'Ownership review opened for '+found.title,'verify/'+claim);
    return {id:claim};
  });
}
export async function claimFor(user,claimId) {
  const row=await one('SELECT c.*,v.attempts,v.answers,v.fields,v.photo FROM claims c JOIN verification v ON c.id=v.claim JOIN reports r ON r.id=c.found WHERE c.id=? AND r.space=?',claimId,user.space);
  requireThat(row && (row.claimant===user.id || user.role==='custodian'),'Claim unavailable.',404);
  return row;
}
function questionEntry(claim) {
  const fields=JSON.parse(claim.fields);
  if(!['Awaiting response','Additional evidence required'].includes(claim.assessment)||claim.attempts>=3) return null;
  return fields[Math.min(claim.attempts,fields.length-1)];
}
export function nextQuestion(claim) {
  const entry=questionEntry(claim);
  return typeof entry==='string'?entry:entry?.field;
}
export async function answerClaim(user,claimId,data) {
  const claim=await claimFor(user,claimId);
  requireThat(claim.claimant===user.id,'Use the claimant account.',403);
  const match=await matchFor(user,claim.match);
  const available=async()=>Number((await one("SELECT count(*) AS count FROM reports WHERE id IN (?,?) AND status='open'",match.lost,match.found)).count)===2;
  const field=nextQuestion(claim);
  requireThat(field && await available(),'This verification session is closed.',409);
  requireThat(data.attempt===undefined || data.attempt===claim.attempts,'The question changed. Reopen the verification session.',409);
  const answer=string(data.answer,1200),photo=jpeg(data.photo);
  requireThat(answer.length>=2,'Enter an ownership detail.');
  const locked=unseal((await one('SELECT sealed FROM evidence WHERE report=?',claim.found)).sealed);
  await event(user.space,'ORACLE',claimId,'running','Comparing the submitted evidence');
  const current=await oracleAnswer(field,answer,field==='photo'?'Compare against the sealed photograph':locked[field],photo,locked.photo,user.space!=='live');
  await event(user.space,'ORACLE',claimId,current.fallback?'fallback':'complete',current.source+' completed');
  return tx(async()=>{
    if(engine==='postgres')await one('SELECT claim FROM verification WHERE claim=? FOR UPDATE',claimId);
    const latest=await claimFor(user,claimId);
    requireThat(latest.attempts===claim.attempts && await available(),'The case changed. Refresh and try again.',409);
    const responses=unseal(claim.answers);
    responses.push({field,answer,...current});
    const attempts=claim.attempts+1;
    const other=await one('SELECT id FROM claims WHERE found=? AND id<>?',claim.found,claimId);
    const more=attempts<JSON.parse(claim.fields).length || (current.verdict!=='consistent' && field!=='photo' && attempts<3);
    const unique=Object.values(Object.fromEntries(responses.map(row=>[row.field,row])));
    const result=sentinel(unique,more,attempts,!!other,(await matchFor(user,claim.match)).detail.hours);
    if(responses.slice(0,-1).some(row=>row.field===field && row.answer!==answer)) result.flags.push('Revised response on the same detail');
    if(result.flags.includes('Revised response on the same detail') && result.assessment==='Strong supporting evidence') result.assessment='Human review required';
    await run('UPDATE verification SET attempts=?,answers=?,photo=COALESCE(?,photo) WHERE claim=?',attempts,seal(responses),photo?seal(photo):null,claimId);
    await run('UPDATE claims SET assessment=?,score=?,flags=?,assessed=? WHERE id=?',result.assessment,result.score,JSON.stringify(result.flags),now(),claimId);
    await event(user.space,'SENTINEL',claimId,'complete',result.assessment);
    await hermes(user.id,result.assessment,'verify/'+claimId);
    for(const reviewer of await all("SELECT id FROM users WHERE space=? AND role='custodian'",user.space)) await hermes(reviewer.id,'Ownership evidence ready for review','admin');
    return {id:claimId,assessment:result.assessment};
  });
}
function credential() {
  const code=randomBytes(8).toString('hex').toUpperCase();
  return {code,hash:digest(code),expires:Date.now()+15*60000};
}
export async function approve(user,claimId,data={}) {
  requireThat(user.role==='custodian','Custodian approval required.',403);
  requireThat(data?.confirm===true,'Explicit custodian confirmation required.',400);
  const claim=await claimFor(user,claimId),match=await matchFor(user,claim.match);
  requireThat(claim.attempts>0 || !JSON.parse(claim.fields).length,'Await a verification response.',409);
  return tx(async()=>{
    if(engine==='postgres'){
      await one('SELECT claim FROM verification WHERE claim=? FOR UPDATE',claimId);
      await all('SELECT id FROM reports WHERE id IN (?,?) ORDER BY id FOR UPDATE',match.lost,match.found);
    }
    const latest=await claimFor(user,claimId);
    requireThat(latest.attempts>0 || !JSON.parse(latest.fields).length,'Await a verification response.',409);
    const statuses=await all('SELECT status FROM reports WHERE id IN (?,?)',match.lost,match.found);
    requireThat(statuses.length===2&&statuses.every(row=>row.status==='open'),'A pickup is already assigned.',409);
    const pickup=credential(),passport=id('PASS');
    await run('INSERT INTO recoveries VALUES(?,?,?,?,?,?,?,?,?,NULL)',passport,match.found,match.lost,latest.id,user.id,now(),pickup.hash,seal(pickup.code),pickup.expires);
    await run("UPDATE reports SET status='approved' WHERE id IN (?,?)",match.lost,match.found);
    await hermes(claim.claimant,'Custodian approved your claim. Bring the pickup credential to the recovery desk.','passport');
    await hermes((await reportFor(user,match.found)).author,'Pickup approved. Deliver the item to the recovery desk.','passport');
    await event(user.space,'HERMES',passport,'complete','Custodian approved pickup');
    return {id:passport};
  });
}
export async function redeem(user,passport,data) {
  requireThat(user.role==='custodian','Custodian pickup validation required.',403);
  const code=string(data?.code,60).toUpperCase();
  requireThat(code.length>=4,'Enter the pickup credential.');
  return tx(async()=>{
    const lock=engine==='postgres'?' FOR UPDATE':'';
    const record=await one('SELECT * FROM recoveries WHERE id=? AND custodian IN (SELECT id FROM users WHERE space=?)'+lock,passport,user.space);
    const ts=Date.now();
    requireThat(record && !record.closed && record.expires>ts && digest(code)===record.codehash,'Credential invalid, expired or already used.',409);
    const updated=await run('UPDATE recoveries SET closed=?,codehash=NULL,sealedcode=NULL WHERE id=? AND closed IS NULL AND expires>?',now(),passport,ts);
    requireThat(updated.changes===1,'Credential invalid, expired or already used.',409);
    await run("UPDATE reports SET status='recovered' WHERE id IN (?,?)",record.lost,record.found);
    const claim=await claimFor(user,record.claim);
    for(const recipient of new Set([claim.claimant,(await reportFor(user,record.found)).author,user.id])) await hermes(recipient,'Pickup confirmed. Your Recovery Passport is complete.','passport');
    await event(user.space,'HERMES',passport,'complete','Single-use credential consumed · case closed');
    return {id:passport};
  });
}
export async function renew(user,passport) {
  const row=await one('SELECT p.* FROM recoveries p JOIN claims c ON p.claim=c.id WHERE p.id=? AND c.claimant=?',passport,user.id);
  requireThat(row && !row.closed && row.expires<=Date.now(),'Credential renewal unavailable.',409);
  const pickup=credential();
  await run('UPDATE recoveries SET codehash=?,sealedcode=?,expires=? WHERE id=?',pickup.hash,seal(pickup.code),pickup.expires,passport);
  return {id:passport};
}
export async function snapshot(user) {
  const reports=(await all('SELECT r.id,r.author,r.kind,r.title,r.description,r.area,r.lat,r.lon,r.occurred,r.created,r.status,r.image IS NOT NULL AS hasImage,d.features,d.origin FROM reports r JOIN dna d ON r.id=d.report WHERE r.space=? ORDER BY r.created DESC',user.space)).map(row=>({...row,features:JSON.parse(row.features)}));
  const matches=(await all('SELECT m.* FROM matches m JOIN reports r ON r.id=m.found WHERE r.space=? ORDER BY m.score DESC',user.space)).map(row=>({...row,detail:JSON.parse(row.detail)}));
  const claims=(await all("SELECT c.id,c.found,c.match,c.claimant,u.name,c.assessment,c.score,c.flags,c.created,v.attempts,v.fields,v.photo IS NOT NULL AS hasPhoto FROM claims c JOIN verification v ON v.claim=c.id JOIN users u ON u.id=c.claimant WHERE u.space=? AND (c.claimant=? OR ?='custodian') ORDER BY c.score DESC",user.space,user.id,user.role)).map(row=>{
    const entry=questionEntry(row);
    const {fields,...safe}=row;
    return {...safe,flags:JSON.parse(row.flags),question:entry?questionText(entry):null};
  });
  const passports=(await all("SELECT p.*,c.claimant,c.assessment,COALESCE(c.assessed,c.created) AS verificationTime,m.created AS matched,u.name AS reviewer FROM recoveries p JOIN claims c ON c.id=p.claim JOIN matches m ON m.id=c.match JOIN reports r ON r.id=p.found JOIN users u ON u.id=p.custodian WHERE r.space=? AND (c.claimant=? OR r.author=? OR ?='custodian') ORDER BY p.approved DESC",user.space,user.id,user.id,user.role)).map(({codehash,sealedcode,...row})=>({...row,code:row.claimant===user.id && sealedcode && row.expires>Date.now()?unseal(sealedcode):null}));
  const notices=await all('SELECT * FROM notices WHERE recipient=? ORDER BY created DESC',user.id);
  const events=await all("SELECT e.agent,e.subject,e.state,e.detail,e.created FROM events e LEFT JOIN claims c ON c.id=e.subject WHERE e.space=? AND (c.id IS NULL OR c.claimant=? OR ?='custodian') ORDER BY e.id DESC LIMIT 60",user.space,user.id,user.role);
  return {user:{id:user.id,name:user.name,role:user.role},demo:user.space!=='live',vision:process.env.GEMINI_API_KEY?'Gemini configured':'Offline baseline',visionInfo:{available:Boolean(process.env.GEMINI_API_KEY),model:process.env.GEMINI_API_KEY?(process.env.GEMINI_MODEL||'gemini-flash-latest'):null},areas:Object.keys(areas),reports,matches,claims,passports,notices,events};
}
