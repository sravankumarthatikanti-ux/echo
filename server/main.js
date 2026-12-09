import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve,extname,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { all,one,run,tx,close,engine } from './persistence/index.js';
import { id,seal,unseal,digest,passwordHash,authentic,requireThat } from './security.js';
import { event,spectre,compareVisual } from './agents.js';
import { answerClaim,approve,claimFor,matchFor,nextQuestion,redeem,renew,reportFor,saveReport,snapshot,startClaim,string } from './workflow.js';
import { newDemo,fixture,memory } from './demo.js';
import { jpeg } from './photos.js';

const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.ico':'image/x-icon'};
const limits=new Map();
function limit(key,max,period=60000) {
  const entry=limits.get(key);
  if(!entry || Date.now()>entry.until) limits.set(key,{count:1,until:Date.now()+period});
  else requireThat(++entry.count<=max,'Too many requests. Try again shortly.',429);
}
setInterval(async()=>{for(const [key,value] of limits) if(value.until<Date.now()) limits.delete(key);try{await run('DELETE FROM sessions WHERE expires<?',Date.now());}catch(error){console.error('Session cleanup failed',error.code||error.name);}},60000).unref();
async function body(req) {
  requireThat(req.headers['content-type']?.startsWith('application/json'),'Send JSON.',415);
  const parts=[];let size=0;
  for await(const part of req) {size+=part.length;requireThat(size<7000000,'Images exceed the upload limit.',413);parts.push(part);}
  try {const input=JSON.parse(Buffer.concat(parts));requireThat(input && typeof input==='object' && !Array.isArray(input),'Invalid JSON');return input;}
  catch {throw Object.assign(new Error('Invalid JSON body.'),{status:400});}
}
async function session(res,user,old) {
  const token=randomBytes(32).toString('hex');
  await tx(async()=>{if(old) await run('DELETE FROM sessions WHERE token=?',old);await run('INSERT INTO sessions VALUES(?,?,?)',digest(token),user.id,Date.now()+7*86400000);});
  res.setHeader('Set-Cookie','echo_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800'+(process.env.COOKIE_SECURE==='true'?'; Secure':''));
  return {ok:true};
}
async function route(req,res,path) {
  const method=req.method;
  const cookie=(req.headers.cookie||'').match(/(?:^|; )echo_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const token=cookie?digest(cookie):'';
  const user=await one('SELECT u.* FROM sessions s JOIN users u ON s.user=u.id WHERE s.token=? AND expires>?',token,Date.now());
  const ip=req.socket.remoteAddress;
  if(method!=='GET') {
    requireThat(!req.headers.origin || req.headers.origin==='http://'+req.headers.host || req.headers.origin==='https://'+req.headers.host,'Origin mismatch.',403);
    limit('write'+ip,180);
  }
  const data=method==='POST'||method==='PUT'?await body(req):{};
  if(path==='health' && method==='GET') return {status:'online'};
  if(path==='session' && method==='GET') return {authenticated:Boolean(user),visionAvailable:Boolean(process.env.GEMINI_API_KEY),model:process.env.GEMINI_API_KEY?(process.env.GEMINI_MODEL||'gemini-flash-latest'):null};
  if(path==='demo' && method==='POST') {
    limit('demo'+ip,20);
    return session(res,await newDemo(),token);
  }
  if(path==='auth' && method==='POST') {
    limit('auth'+ip,18,300000);
    const email=string(data.email,180).toLowerCase(),password=string(data.password,180);
    requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid email.');
    if(data.action==='register') {
      requireThat(password.length>=12 && string(data.name,70),'Use a name and a password of at least 12 characters.');
      requireThat(!await one('SELECT id FROM users WHERE email=?',email),'Account unavailable.',409);
      const inserted=await run("INSERT INTO users VALUES(?,'live',?,'member',?,?) ON CONFLICT(email) DO NOTHING",id('USR'),string(data.name,70),email,passwordHash(password));
      requireThat(inserted.changes>0,'Account unavailable.',409);
    }
    const account=await one('SELECT * FROM users WHERE email=?',email);
    requireThat(account && authentic(password,account.password),'Email or password incorrect.',401);
    return session(res,account,token);
  }
  requireThat(user,'Sign in or open a private demo workspace.',401);
  if(path==='demo/reset' && method==='POST') {
    requireThat(user.space!=='live','Only a demonstration workspace can be reset.',403);
    const next=await newDemo();
    await run('DELETE FROM workspaces WHERE id=?',user.space);
    return session(res,next,token);
  }
  if(method==='GET' && path==='state') return snapshot(user);
  if(method==='POST' && path==='logout') {await run('DELETE FROM sessions WHERE token=?',token);res.setHeader('Set-Cookie','echo_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');return {ok:true};}
  if(method==='POST' && path==='role') {
    requireThat(user.space!=='live','Role switching is restricted to demonstration accounts.',403);
    const next=await one('SELECT * FROM users WHERE space=? AND role=?',user.space,string(data.role));
    requireThat(next,'Unknown role.');return session(res,next,token);
  }
  if(method==='POST' && path==='fixture') return fixture(user,data.kind);
  if(method==='POST' && path==='analyse') {
    limit('vision'+user.id,12);
    requireThat(typeof data.photo==='string' && data.photo.length>0,'Upload a JPEG photograph to analyze.');
    const job=id('SCAN');await event(user.space,'SPECTRE',job,'running','Examining public photograph');
    try{
      const result=await spectre(data.photo);
      await event(user.space,'SPECTRE',job,result.mode==='fallback'?'fallback':'complete',result.origin);
      const origin=result.mode==='live'?'Live Gemini ('+result.model+') · reporter-confirmed observations':result.mode==='offline'?'Offline pixel analysis · reporter observations':'Gemini fallback · reporter observations';
      return {...result,scanReceipt:seal({type:'public-scan',user:user.id,hash:digest(data.photo),origin})};
    }catch(error){await event(user.space,'SPECTRE',job,'failed','Image analysis could not complete');throw error;}
  }
  if(method==='POST' && path==='vision/compare') {
    limit('vision'+user.id,12);
    let lostObj,foundObj,subject='VISION-COMPARE';
    if(data.matchId) {
      const match=await matchFor(user,string(data.matchId,80));
      const [l,f,ld,fd]=await Promise.all([reportFor(user,match.lost),reportFor(user,match.found),one('SELECT features FROM dna WHERE report=?',match.lost),one('SELECT features FROM dna WHERE report=?',match.found)]);
      lostObj={...l,features:JSON.parse(ld.features)};foundObj={...f,features:JSON.parse(fd.features)};subject=match.id;
    } else if(data.lostId && data.foundId) {
      const lId=string(data.lostId,80),fId=string(data.foundId,80);
      const [l,f,ld,fd]=await Promise.all([reportFor(user,lId),reportFor(user,fId),one('SELECT features FROM dna WHERE report=?',lId),one('SELECT features FROM dna WHERE report=?',fId)]);
      lostObj={...l,features:JSON.parse(ld.features)};foundObj={...f,features:JSON.parse(fd.features)};subject=lId;
    } else {
      const lp=jpeg(data.lostPhoto),fp=jpeg(data.foundPhoto);
      requireThat(lp && fp,'Upload both lost and found photographs to compare.');
      lostObj={title:string(data.lostTitle||'Lost object',90),image:lp,features:{}};
      foundObj={title:string(data.foundTitle||'Found object',90),image:fp,features:{}};
    }
    const result=await compareVisual(lostObj,foundObj);
    await event(user.space,'SPECTRE',subject,result.mode==='fallback'?'fallback':'complete','Visual comparison ('+result.mode+')');
    return result;
  }
  if(method==='POST' && path==='reports') return saveReport(user,data);
  const segments=path.split('/');
  requireThat(segments.length<=3 && segments.every(Boolean),'Endpoint unavailable.',404);
  const [resource,identity,action]=segments;
  if(resource==='reports' && identity) {
    const report=await reportFor(user,identity);
    if(method==='GET' && action==='photo') {
      requireThat(report.image,'No public photograph.',404);
      res.setHeader('Content-Type','image/jpeg');res.end(report.image);return;
    }
    if(method==='GET' && action==='evidence') {
      requireThat(user.role==='custodian' || report.author===user.id,'Evidence is sealed.',403);
      return unseal((await one('SELECT sealed FROM evidence WHERE report=?',identity)).sealed);
    }
    if(method==='PUT' && !action) return saveReport(user,data,report);
    if(method==='DELETE' && !action) {
      requireThat(report.author===user.id && report.status==='open','Only your own open report can be removed.',403);
      requireThat(!await one('SELECT c.id FROM claims c JOIN matches m ON c.match=m.id WHERE m.found=? OR m.lost=?',identity,identity),'Ownership review in progress.',409);
      return tx(async()=>{
        if(engine==='postgres')await one('SELECT id FROM reports WHERE id=? FOR UPDATE',identity);
        requireThat(!await one('SELECT c.id FROM claims c JOIN matches m ON c.match=m.id WHERE m.found=? OR m.lost=?',identity,identity),'Ownership review in progress.',409);
        await run("DELETE FROM notices WHERE target IN (SELECT 'case/' || id FROM matches WHERE found=? OR lost=?)",identity,identity);
        await run('DELETE FROM reports WHERE id=?',identity);
        return {ok:true};
      });
    }
  }
  if(method==='POST' && path==='claims') return startClaim(user,string(data.match));
  if(resource==='claims' && action==='answer' && method==='POST') return answerClaim(user,identity,data);
  if(resource==='claims' && action==='memory' && method==='POST') {
    const claim=await claimFor(user,identity);
    requireThat((await reportFor(user,claim.found)).title==='Graphite wireless earbuds' && nextQuestion(claim),'No demonstration testimony available.');
    return answerClaim(user,identity,memory(user,nextQuestion(claim)));
  }
  if(resource==='claims' && action==='review' && method==='GET') {
    requireThat(user.role==='custodian','Custodian access required.',403);
    const claim=await claimFor(user,identity),match=await matchFor(user,claim.match);
    const prior=unseal((await one('SELECT sealed FROM evidence WHERE report=?',match.lost)).sealed);
    const lost=await reportFor(user,match.lost);
    const foundEvidence=await one('SELECT sealed FROM evidence WHERE report=?',match.found);
    return {responses:unseal(claim.answers),photo:claim.photo?unseal(claim.photo):null,priorPhoto:lost.author===claim.claimant?prior.photo:null,locked:unseal(foundEvidence.sealed)};
  }
  if(resource==='claims' && action==='approve' && method==='POST') return approve(user,identity,data);
  if(resource==='passports' && action==='pickup' && method==='POST') return redeem(user,identity,data);
  if(resource==='passports' && action==='renew' && method==='POST') return renew(user,identity);
  if(resource==='notices' && identity && !action && method==='POST') {
    const result=await run('UPDATE notices SET seen=1 WHERE recipient=? AND (id=? OR ?=?)',user.id,identity,identity,'all');
    requireThat(identity==='all' || result.changes>0,'Notification unavailable.',404);
    return {ok:true};
  }
  requireThat(false,'Endpoint unavailable.',404);
}
const server=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  res.setHeader('Cache-Control','no-store');
  try {
    const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(path.startsWith('/api/')) {
      const result=await route(req,res,path.slice(5));
      if(!res.writableEnded) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));}
      return;
    }
    requireThat(req.method==='GET'||req.method==='HEAD','Invalid method.',405);
    const target=resolve(publicDir,'.'+(path==='/'?'/index.html':path));
    requireThat(target.startsWith(resolve(publicDir)+sep) && mime[extname(target)],'File unavailable.',404);
    const content=await readFile(target);
    res.setHeader('Content-Type',mime[extname(target)]);
    res.end(req.method==='HEAD'?undefined:content);
  } catch(error) {
    const status=error.status || (error.code==='ENOENT'?404:500);
    if(status===500) console.error(error.name,error.code||'request failure');
    res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.status?error.message:status===404?'File unavailable.':'Request failed. Please retry.'}));
  }
});
server.on('close',()=>close().catch(error=>console.error('Database close failed',error.code||error.name)));
const shutdown=()=>{server.close();server.closeIdleConnections();};
process.once('SIGTERM',shutdown);
process.once('SIGINT',shutdown);
server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('ECHO listening at http://'+(process.env.HOST||'127.0.0.1')+':'+server.address().port+' · '+engine));
