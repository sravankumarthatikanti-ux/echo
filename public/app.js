import {api,esc,icon,btn,pill,stamp,empty,modal,close,toast,getReport,photo,agents} from './ui.js';
import {landing} from './landing.js';
import {shell,overview,investigations,detail,caseView,radarResults,verifyView,admin,passports,notifications,missing,reportRow,feed} from './views.js';
import {switchMode,setDivider,watchPhotographs} from './comparison.js';
import {clearDraft,prepareImage,reportForm,back,fileChange,submitReport,setReportCarryover} from './report.js';
import {visionView,setVisionTab,updateVisionField,handleVisionFile,handleVisionSelect,runVisionCompare,getVisionCarryover,resetVision} from './vision.js';

const root=document.querySelector('#app');
const route=()=>location.hash.slice(1)||'home';
const landingRoutes=['home','how','agents'];
let state,renderSequence=0,busy=false,caseVisual={};
let protocol=JSON.parse(sessionStorage.getItem('echo.protocol')||'null');
function saveProtocol(value) {
  protocol=value;
  if(value) sessionStorage.setItem('echo.protocol',JSON.stringify(value));else sessionStorage.removeItem('echo.protocol');
}
async function sync(){state=await api('state');}
async function enter(){
  if(!state){
    const sess=await api('session');
    if(!sess.authenticated){await api('demo',{});saveProtocol(null);}
  }
  await sync();
}
function showError(error) {
  if(error.status===401 && state){
    state=null;
    toast('Session expired. Please sign in or reopen the demo workspace.');
  }
  const formError=document.querySelector('dialog[open] .formerror')||document.querySelector('.formerror');
  if(formError)formError.textContent=error.message;
  toast(error.message);
}
const stages=[
  ['File the lost report','Alex last saw graphite earbuds outside North Library. Submit the prepared lost report.','Create lost report'],
  ['Record the finding','Sam found a scratched case at Library Plaza. A second case with a red wrist loop provides a comparison.','Create found reports'],
  ['Inspect the candidate match','Compare the two photographs, Object DNA and the weighted evidence breakdown.','Inspect evidence'],
  ['Test an unsupported claim','Taylor recalls a different marking. Submit this account’s prepared statement and inspect the result.','Submit competing claim'],
  ['Hear the owner’s account','Alex supplies a private recollection and a prior photograph from the demonstration record.','Submit owner testimony'],
  ['Answer the follow-up','A second private detail remains. Submit the owner’s independent recollection.','Submit follow-up'],
  ['Compare the two claims','Switch to the custodian workspace to compare the statements and inspect supporting photographs.','Review competing claims'],
  ['Make the custody decision','Inspect the evidence below, then choose a claim and explicitly approve pickup.','Inspect recommended claim'],
  ['Collect the pickup credential','Open the owner’s notification and copy the time-limited credential to present at the recovery desk.','Open owner notification'],
  ['Validate the pickup','Copy the owner’s credential below, then enter it at the custodian desk to confirm handover.','Go to pickup desk'],
  ['Recovery complete','The passport now records the handover and case closure. Download the certificate or repeat the protocol.','View Recovery Passport']
];
function banner() {
  if(!protocol||protocol.hidden||!state.demo)return '';
  const [title,desc,label]=stages[protocol.step];
  return `<section class="protocol"><div class="rowhead"><span class="mono">THE ECHO PROTOCOL · ${String(protocol.step+1).padStart(2,'0')} / 11</span><button type="button" class="textbtn" data-action="reset">Reset demo</button></div><h2>${esc(title)}</h2><p>${esc(desc)}</p><div class="actions">${btn(label,'advance','primary',protocol.step===10?'badge-check':'arrow-right')}${btn('Exit guide','endguide','','x')}</div></section>`;
}
function draw() {
  const path=route(),[page,identity]=path.split('/');
  if(landingRoutes.includes(page)) {
    root.innerHTML=landing();document.title='ECHO — Lost is not forever.';
    return;
  }
  if(!state)return;
  const views={
    overview:()=>overview(state),
    dashboard:()=>overview(state),
    vision:()=>visionView(state),
    investigations:()=>investigations(state,false),
    radar:()=>investigations(state,true),
    'report-detail':()=>detail(state,identity),
    case:()=>caseView(state,identity,caseVisual[identity]||null),
    verify:()=>verifyView(state,identity),
    admin:()=>admin(state),
    passport:()=>passports(state),
    notifications:()=>notifications(state),
    report:()=>reportForm(state,['lost','found'].includes(identity)?identity:'lost'),
    edit:()=>{const row=getReport(state,identity);return row?.author===state.user.id?reportForm(state,row.kind,row):missing();}
  };
  root.innerHTML=shell(state,path,(views[page]||missing)(),banner());
  if(page==='case'){watchPhotographs();setDivider(50);}
  document.title=(root.querySelector('.pagehead h1')?.textContent||'Investigation')+' · ECHO';
}
async function render() {
  const sequence=++renderSequence;
  document.body.classList.remove('mobile-open');close();clearDraft();
  if(landingRoutes.includes(route())){draw();return;}
  if(!state)root.innerHTML='<div class="loading">Opening investigation workspace…</div>';
  try{await enter();if(sequence===renderSequence)draw();}
  catch(error){if(sequence===renderSequence)root.innerHTML=empty('wifi-off','Workspace unavailable',error.message,btn('Retry','retry'));}
}
window.addEventListener('hashchange',()=>{window.scrollTo(0,0);render();});
async function go(path) {if(route()===path){await sync();draw();}else location.hash=path;}
async function role(name){if(state.user.role!==name){await api('role',{role:name});clearDraft();await sync();}}
async function startProtocol(force=false) {
  await enter();
  if(!state.demo && !force){modal('Open a demo workspace','<p>The guided protocol uses isolated role accounts. You can sign back in to your shared workspace afterward.</p><div class="block">'+btn('Open isolated demo','newprotocol','primary')+'</div>');return;}
  if(!state.demo){await api('demo',{});await sync();}
  saveProtocol(protocol?{...protocol,hidden:false}:{step:0});close();await go('overview');
}
function next(step,extra={}){saveProtocol({...protocol,step,...extra});}
async function advance() {
  const stage=protocol.step;
  if(stage===0){await role('owner');const row=await api('fixture',{kind:'lost'});next(1,{lost:row.id});await go('report-detail/'+row.id);}
  if(stage===1){await role('finder');const row=await api('fixture',{kind:'found'});await sync();const match=state.matches.find(candidate=>candidate.found===row.id&&candidate.lost===protocol.lost);if(!match)throw new Error('Fixture match unavailable. Reset the demo to rebuild the case.');next(2,{match:match.id});await go('investigations');}
  if(stage===2){next(3);await go('case/'+protocol.match);}
  if(stage===3){await role('challenger');const claim=await api('claims',{match:protocol.match});await api('claims/'+claim.id+'/memory',{});next(4,{weak:claim.id});await go('verify/'+claim.id);}
  if(stage===4){await role('owner');const claim=await api('claims',{match:protocol.match});await api('claims/'+claim.id+'/memory',{});next(5,{strong:claim.id});await go('verify/'+claim.id);}
  if(stage===5){await role('owner');await api('claims/'+protocol.strong+'/memory',{});next(6);await go('verify/'+protocol.strong);}
  if(stage===6){await role('custodian');next(7);await go('admin');}
  if(stage===7){await role('custodian');await inspect(protocol.strong);}
  if(stage===8){await role(protocol.recipient||'owner');const notice=state.notices.find(row=>row.target==='passport');if(notice)await api('notices/'+notice.id,{});next(9);await go('passport');}
  if(stage===9){await role('custodian');await go('passport');pickupModal(protocol.passport);}
  if(stage===10){await go('passport');}
}
function account() {
  modal('Workspace profile',`<div class="stack"><p><strong>${esc(state.user.name)}</strong> · ${esc(state.user.role)}</p><p>${esc(state.vision)}. ${state.demo?'This browser session has an isolated demo workspace. Sign in to work with shared reports.':'Your account uses the shared report workspace.'}</p>${state.demo?`<label class="field">Demo role<select id="rolepick">${['owner','finder','challenger','custodian'].map(value=>`<option ${state.user.role===value?'selected':''}>${value}</option>`).join('')}</select></label>${btn('Switch demo role','switchrole','','circle-user-round')}${btn('Sign in or create account','auth','primary','log-in')}`:''}${btn('Sign out','logout','','log-out')}</div>`);
}
function agentsModal() {
  modal('Agent activity & architecture',`<div class="stack"><p>${esc(state.vision)}. SPECTRE and ORACLE optionally call Gemini when configured; RADAR, CHRONOS, SENTINEL and HERMES execute deterministic logic.</p><h3>Recent execution log</h3>${feed(state.events.slice(0,15))}<h3>Agent roles</h3>${agents.map(([n,r,g,d])=>`<div class="listrow"><div><strong>${esc(n)} · ${esc(r)}</strong><small>${esc(d)}</small></div></div>`).join('')}</div>`);
}
function authForm(register=false) {
  modal(register?'Create a shared account':'Sign in to ECHO',`<form id="authform" class="stack" data-mode="${register?'register':'login'}">${register?'<label class="field">Display name<input name="name" required maxlength="70" autocomplete="name"></label>':''}<label class="field">Email<input name="email" type="email" required autocomplete="email"></label><label class="field">Password<input name="password" type="password" minlength="${register?12:1}" required autocomplete="${register?'new-password':'current-password'}"></label><p class="formerror" role="alert"></p><button class="button primary" type="submit">${register?'Create account':'Sign in'}</button>${btn(register?'Use an existing account':'Create an account',register?'auth':'register','','')}</form>`);
}
function evidencePhoto(value,label){return value?`<figure><img src="${esc(value)}" alt="${esc(label)}"><figcaption class="footnote">${esc(label)}</figcaption></figure>`:'';}
async function inspect(identity) {
  const data=await api('claims/'+identity+'/review');
  const claim=state.claims.find(row=>row.id===identity),match=state.matches.find(row=>row.id===claim.match);
  modal('Custodian evidence review',`<div class="stack"><div>${pill(claim.assessment)} ${pill(claim.name)}</div><p>${esc(match.detail.reason)}</p><h3>Sealed finder evidence</h3>${Object.entries(data.locked).filter(([key])=>key!=='photo').map(([key,value])=>`<p><strong>${esc(key)}</strong> · ${esc(value)}</p>`).join('')}${evidencePhoto(data.locked.photo,'Private finder photograph')}<h3>Claimant responses</h3>${data.responses.map(row=>`<div class="panel"><small class="caseid">${esc(row.field)} / ${esc(row.verdict)}</small><p>${esc(row.answer)}</p><small class="muted">${esc(row.source)}</small></div>`).join('')}${evidencePhoto(data.photo,'Previous photograph supplied with this claim')}${evidencePhoto(data.priorPhoto,'Previous photograph from the lost report')}${getReport(state,claim.found).status==='open'&&claim.assessment!=='Awaiting response'?btn('Review pickup approval','approve:'+identity,'primary','shield-check'):''}</div>`);
}
function pickupModal(identity) {
  modal('Confirm physical pickup',`<form id="pickupform" data-id="${esc(identity)}" class="stack"><p>Ask the claimant for the credential, check the object and confirm the handover.</p><label class="field">Pickup credential<input name="code" required maxlength="32" autocomplete="off" spellcheck="false"></label><p class="formerror" role="alert"></p><button class="button primary" type="submit">Validate and close case</button></form>`);
}
function searchResults(query=''){
  const needle=query.trim().toLowerCase();
  const rows=state.reports.filter(row=>[row.id,row.title,row.description,row.area].some(value=>value?.toLowerCase().includes(needle)));
  const matches=state.matches.filter(row=>row.id.toLowerCase().includes(needle));
  return rows.slice(0,12).map(reportRow).join('')+matches.slice(0,5).map(row=>`<a href="#case/${row.id}" class="listrow"><strong>${esc(row.id)}</strong>${pill(row.score+'% similarity')}</a>`).join('')||'<p class="muted">No matching records.</p>';
}
function certificate(identity){
  const pass=state.passports.find(row=>row.id===identity&&row.closed);if(!pass)return;
  const lines=['ECHO — Recovery certificate','',pass.id,getReport(state,pass.found).title,'Report filed · '+getReport(state,pass.found).created,'Match recorded · '+pass.matched,'Verification · '+pass.assessment,'Custodian approval · '+pass.approved,'Pickup and closure · '+pass.closed,'','Reunited. Another story finds its way home.',state.demo?'Isolated demonstration record.':'Custodian-confirmed handover record.'];
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=pass.id+'-certificate.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function act(action) {
  const [name,value]=action.split(':');
  switch(name) {
    case 'dismiss':close();return;
    case 'launch':await enter();await go('overview');return;
    case 'launch-vision':await enter();await go('vision');return;
    case 'retry':await render();return;
    case 'go':close();await go(value);return;
    case 'protocol':await startProtocol();return;
    case 'newprotocol':await startProtocol(true);return;
    case 'advance':await advance();return;
    case 'endguide':saveProtocol({...protocol,hidden:true});draw();return;
    case 'reset':modal('Reset this demo workspace?',`<p>This removes reports, claims and pickup records in this isolated workspace and starts the protocol again.</p><div class="actions block">${btn('Reset demo','confirmreset','primary','rotate-ccw')}${btn('Cancel','dismiss','','')}</div>`);return;
    case 'confirmreset':await api('demo/reset',{});resetVision();caseVisual={};saveProtocol({step:0});await sync();close();await go('overview');return;
    case 'trait':modal(value==='material'?'Object DNA · Matte shell':'Object DNA · USB-C port',value==='material'?'<p>The specimen has a matte graphite exterior. Precise material requires reporter confirmation.</p>':'<p>The front-facing photograph shows a USB-C charging port opening. This specimen illustrates an image-supported observation.</p>');return;
    case 'toggle-nav':document.body.classList.toggle(innerWidth<=780?'mobile-open':'compact');return;
    case 'account':account();return;
    case 'agents':agentsModal();return;
    case 'auth':authForm();return;
    case 'register':authForm(true);return;
    case 'switchrole':await role(document.querySelector('#rolepick').value);close();await go('overview');return;
    case 'logout':await api('logout',{});state=null;clearDraft();resetVision();caseVisual={};saveProtocol(null);close();location.hash='home';return;
    case 'search':modal('Search investigations',`<input id="query" placeholder="Object, area or case ID" aria-label="Search"><div id="results" class="block">${searchResults()}</div>`);document.querySelector('#query').focus();return;
    case 'vision-tab':setVisionTab(value);draw();return;
    case 'vision-clear':resetVision();draw();return;
    case 'vision-file':{const carry=getVisionCarryover();if(carry)setReportCarryover(value,carry);await go('report/'+value);return;}
    case 'vision-compare':await runVisionCompare(draw);return;
    case 'casevision':{caseVisual[value]=await api('vision/compare',{matchId:value});draw();return;}
    case 'reportback':back(document.querySelector('#reportform'));draw();return;
    case 'remove':modal('Remove this report?',`<p>Its candidate matches will also be removed.</p><div class="actions block">${btn('Remove report','delete:'+value,'danger','trash-2')}${btn('Cancel','dismiss','','')}</div>`);return;
    case 'delete':await api('reports/'+value,undefined,'DELETE');close();await go('investigations');return;
    case 'benchmode':switchMode(value);return;
    case 'comparetrait':{
      const match=state.matches.find(row=>row.id===route().split('/')[1]),trait=match?.detail.observations[Number(value)];
      if(!trait)return;
      document.querySelector('#trait-lost').textContent=trait.name+' / '+trait.left;
      document.querySelector('#trait-found').textContent=trait.name+' / '+trait.right;
      document.querySelector('#agreement').textContent=trait.score+'% agreement';
      document.querySelectorAll('.traitstrip button').forEach(node=>node.setAttribute('aria-pressed',String(node.dataset.action===action)));
      return;
    }
    case 'zoom':{const row=getReport(state,value);modal(row.title,photo(row)+`<p class="block">${esc(row.description)}</p>`);return;}
    case 'claim':{const claim=await api('claims',{match:value});await go('verify/'+claim.id);return;}
    case 'review':await inspect(value);return;
    case 'approve':modal('Authorize pickup?',`<form class="stack" id="approveform" data-id="${esc(value)}"><p>This assigns the object to ${esc(state.claims.find(row=>row.id===value).name)} and issues a single-use credential.</p><label class="checkline"><input type="checkbox" required>I reviewed the evidence and authorize this handover.</label><p class="formerror" role="alert"></p><button class="button primary" type="submit">Approve pickup</button></form>`);return;
    case 'pickup':pickupModal(value);return;
    case 'copy':try{await navigator.clipboard.writeText(value);toast('Pickup credential copied.');}catch{toast('Copy failed — select and copy manually.');}return;
    case 'renew':await api('passports/'+value+'/renew',{});await sync();draw();return;
    case 'certificate':certificate(value);return;
    case 'readall':await api('notices/all',{});await sync();draw();return;
    case 'notice':{const notice=state.notices.find(row=>row.id===value);await api('notices/'+value,{});await go(notice.target);return;}
  }
}
document.addEventListener('click',async event=>{
  const node=event.target.closest('[data-action]');
  if(!node){if(event.target.closest('a')&&document.querySelector('dialog').open)close();return;}
  if(busy)return;
  busy=true;node.disabled=true;
  try{await act(node.dataset.action);}catch(error){showError(error);}finally{busy=false;node.disabled=false;}
});
document.addEventListener('input',event=>{
  if(event.target.id==='wipe-position')setDivider(event.target.value);
  if(event.target.id==='query')document.querySelector('#results').innerHTML=searchResults(event.target.value);
  if(event.target.closest('.filters'))document.querySelector('#mapresults').innerHTML=radarResults(state);
  if(event.target.dataset.visionField)updateVisionField(event.target.dataset.visionField,event.target.value);
});
document.addEventListener('change',async event=>{
  if(event.target.form?.id==='reportform' && event.target.type==='file')try{await fileChange(event.target,draw);}catch(error){showError(error);}
  if(['vision-upload','cmp-lost-file','cmp-found-file'].includes(event.target.id))await handleVisionFile(event.target,draw);
  if(['cmp-lost','cmp-found'].includes(event.target.id))handleVisionSelect(event.target.id,event.target.value,draw);
});
document.addEventListener('submit',async event=>{
  event.preventDefault();
  if(busy)return;busy=true;
  const form=event.target,button=form.querySelector('button[type="submit"],button:not([type])');
  if(button)button.disabled=true;
  try {
    if(form.id==='reportform')await submitReport(form,draw,route().startsWith('edit/')?route().split('/')[1]:null);
    if(form.id==='authform'){await api('auth',{...Object.fromEntries(new FormData(form)),action:form.dataset.mode});saveProtocol(null);clearDraft();resetVision();caseVisual={};await sync();close();await go('overview');}
    if(form.id==='answerform'){
      const answer=form.elements.answer.value.trim();
      if(answer.length<2)throw new Error('Enter an ownership detail of at least 2 characters.');
      await api('claims/'+route().split('/')[1]+'/answer',{answer,photo:await prepareImage(form.elements.photo.files[0])});await sync();draw();
    }
    if(form.id==='approveform'){const pass=await api('claims/'+form.dataset.id+'/approve',{confirm:true});if(protocol?.step===7)next(8,{passport:pass.id,recipient:form.dataset.id===protocol.weak?'challenger':'owner'});close();await go('passport');}
    if(form.id==='pickupform'){await api('passports/'+form.dataset.id+'/pickup',{code:form.elements.code.value.trim()});if(protocol?.step===9)next(10);close();await go('passport');toast('Reunited. Another story finds its way home.');}
  }catch(error){showError(error);}finally{busy=false;if(button)button.disabled=false;}
});
let poll=false;
setInterval(async()=>{
  if(poll||busy||document.hidden||document.querySelector('dialog').open||!['overview','dashboard','notifications'].includes(route()))return;
  poll=true;try{await sync();if(!busy&&['overview','dashboard','notifications'].includes(route())&&!document.querySelector('dialog').open)draw();}catch{}finally{poll=false;}
},8000);
render();
