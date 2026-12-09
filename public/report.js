import {esc,icon,btn,heading,api,toast,pill} from './ui.js';
let draft=null,carryover=null;
const labels={
  category:'Category',brand:'Brand',model:'Model',colour:'Colour',material:'Material',shape:'Shape',
  damage:'Visible damage',scratches:'Scratches / scuffs',stickers:'Stickers / decals',engravings:'Engravings / monograms',
  markings:'Public markings',accessories:'Accessories'
};
const privateLabels={marking:'Personal marking',damage:'Hidden damage',accessory:'Private accessory',detail:'Other private identifier'};
export const clearDraft=()=>{draft=null;};
export function setReportCarryover(kind,data){
  carryover={kind,...data};
  draft=null;
}
export async function prepareImage(file) {
  if(!file)return null;
  if(file.size===0)throw new Error('Selected file is empty (0 bytes).');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024) throw new Error('Choose a JPG, PNG or WebP under 12 MB.');
  let bitmap;
  try{bitmap=await createImageBitmap(file);}catch{throw new Error('This photograph could not be opened. Choose another JPG, PNG or WebP.');}
  const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  const result=canvas.toDataURL('image/jpeg',.81);
  if(result.length>3100000)throw new Error('Please choose a smaller photograph.');
  return result;
}
function input(name,label,value,options='') {
  return `<label class="field"><span>${esc(label)}</span><input name="${name}" value="${esc(value)}" ${options}></label>`;
}
function upload(name,label) {
  return `<div class="field wide"><span>${esc(label)}</span><label class="drop"><input type="file" name="${name}" accept="image/jpeg,image/png,image/webp" aria-label="${esc(label)}">${draft[name]?`<img src="${esc(draft[name])}" alt="Selected image preview">`:icon('image-plus',25)}<span>Drop a photo or select a file</span><small>JPG, PNG or WebP · up to 12 MB</small></label></div>`;
}
function initialize(key,kind,existing) {
  const date=existing?.occurred?new Date(existing.occurred):new Date();
  const localDate=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const pre=carryover && !existing ? carryover : null;
  carryover=null;
  draft={
    key,kind:pre?.kind||kind,requestId:crypto.randomUUID(),step:0,
    title:existing?.title||'',description:existing?.description||'',
    features:{...(pre?.features||existing?.features||{})},
    suggestions:pre?.suggestions||{},
    area:existing?.area||'',occurred:localDate,lat:existing?.lat??'',lon:existing?.lon??'',
    private:{},image:pre?.image||null,privatePhoto:null,
    source:pre?.source||'Reporter observations',uncertain:pre?.uncertain||[],scanReceipt:pre?.scanReceipt||null,
    aiMode:pre?.suggestions && Object.keys(pre.suggestions).length ? 'live' : null
  };
}
export function reportForm(state,kind,existing) {
  const key=existing?.id||kind;
  if(draft?.key!==key) initialize(key,kind,existing);
  const step=draft.step;
  const switcher=!existing?`<div class="tabs" role="tablist" aria-label="Report type"><a role="tab" aria-selected="${draft.kind==='lost'}" href="#report/lost">Lost item</a><a role="tab" aria-selected="${draft.kind==='found'}" href="#report/found">Found item</a></div>`:'';
  let content;
  if(step===0) content=`${upload('image','Public object photograph (optional)')}<p class="wide hint">Upload a public view for SPECTRE Object DNA analysis. Keep identifying close-ups for the sealed evidence step. ${existing?.hasImage?'Your existing photo is retained unless replaced.':''}</p>${input('title','Object name',draft.title,'required minlength="3" maxlength="90" placeholder="e.g. Graphite wireless earbuds"')}${input('category','Category',draft.features.category||'','required maxlength="100" list="categories" placeholder="Select or type"')}<datalist id="categories">${['Electronics','Bags','Accessories','Keys','Clothing','Documents','Other'].map(value=>`<option>${value}</option>`).join('')}</datalist><label class="field wide"><span>Public description</span><textarea name="description" required minlength="8" maxlength="1800" placeholder="Describe what another person could observe">${esc(draft.description)}</textarea></label>`;
  if(step===1) {
    const uncertain=draft.uncertain?.length?`<div class="callout-box warn wide"><strong>Uncertain inferences (excluded from automatic matching)</strong><p>${esc(draft.uncertain.join(' · '))}</p></div>`:'';
    content=`<div class="wide"><h2>Confirm Object DNA</h2><p>${esc(draft.source)}. ${state.visionInfo?.available?'Review and confirm any AI-extracted details before filing.':'Enter observed characteristics manually.'}</p></div>${uncertain}${Object.entries(labels).filter(([key])=>key!=='category').map(([key,label])=>input(key,label,draft.features[key]||'','maxlength="250"')).join('')}<label class="field"><span>Approximate public area</span><input name="area" maxlength="100" list="areas" value="${esc(draft.area)}" placeholder="Area or neighbourhood"><datalist id="areas">${(state.demo?state.areas:[]).map(area=>`<option>${esc(area)}</option>`).join('')}</datalist></label>${input('occurred',draft.kind==='lost'?'Last seen (local time)':'Found (local time)',draft.occurred,'type="datetime-local"')}`+input('lat','Approximate latitude (optional)',draft.lat,'type="number" min="-90" max="90" step="any"')+input('lon','Approximate longitude (optional)',draft.lon,'type="number" min="-180" max="180" step="any"')+'<p class="wide hint">Use a neighbourhood name. Coordinates are rounded before storage. Leave both blank when unknown.</p>';
  }
  if(step===2) content=`<div class="wide"><h2>Blind Evidence Lock</h2><p>${draft.kind==='found'?'Add private details a genuine owner could independently recall. Each non-empty category can supply a blind question.':'Record a private identifier or attach a previous ownership photograph for custodian review.'} ${existing?'Leave fields empty to retain existing sealed evidence.':''}</p></div>${Object.entries(privateLabels).map(([key,label])=>input('private_'+key,label,draft.private[key]||'','maxlength="300"')).join('')}${upload('privatePhoto',draft.kind==='lost'?'Private previous ownership photograph':'Sealed identifying photograph')}`;
  return heading('Report intake',existing?'Edit report':draft.kind==='lost'?'Report a lost item':'Report a found item')+switcher+`<section class="panel formbox"><div class="steps">${['Object','Observations','Sealed evidence'].map((label,index)=>`<span class="${index<=step?'active':''}">0${index+1} / ${label}</span>`).join('')}</div><form id="reportform"><div class="formgrid">${content}</div><p class="formerror" role="alert"></p><div class="actions block">${step?btn('Back','reportback','','arrow-left'):''}<button class="button primary" type="submit">${step<2?'Continue':'Submit report'} ${icon('arrow-right',16)}</button></div></form></section>`;
}
function collect(form) {
  for(const [key,value] of new FormData(form)) {
    if(typeof value!=='string')continue;
    if(key.startsWith('private_')) draft.private[key.slice(8)]=value;
    else if(Object.hasOwn(labels,key)) draft.features[key]=value;
    else draft[key]=value;
  }
}
export function back(form) {collect(form);draft.step--;}
export async function fileChange(node,redraw) {
  const current=draft,form=node.form,file=node.files[0],drop=node.closest('.drop');
  if(!file)return;
  collect(form);drop.classList.add('busy');
  const controls=[...form.elements];controls.forEach(control=>control.disabled=true);
  try{
    const image=await prepareImage(file);
    if(draft!==current)return;
    if(node.name==='image') {
      drop.querySelector('span').textContent='SPECTRE analyzing public image…';
      const result=await api('analyse',{photo:image});
      if(draft!==current)return;
      for(const [name,old] of Object.entries(current.suggestions||{})){
        if(current.features[name]===old)delete current.features[name];
      }
      current.features={...result.features,...current.features};
      current.suggestions=result.features;
      current.source=result.origin+' · '+result.image.width+' × '+result.image.height+' px';
      current.uncertain=result.uncertain||[];
      current.scanReceipt=result.scanReceipt;
      current.aiMode=result.mode;
      toast(result.origin);
    }
    current[node.name]=image;
    if(draft===current) redraw();
  } finally {
    controls.forEach(control=>control.disabled=false);drop.classList.remove('busy');node.value='';
    if(drop.isConnected)drop.querySelector('span').textContent='Drop a photo or select a file';
  }
}
export async function submitReport(form,redraw,existing) {
  collect(form);
  if(draft.step===0) {
    if(String(draft.title||'').trim().length<3)throw new Error('Enter an object name of at least 3 characters.');
    if(!String(draft.features?.category||'').trim())throw new Error('Select or enter an object category.');
    if(String(draft.description||'').trim().length<8)throw new Error('Enter a public description of at least 8 characters.');
    draft.step=1;redraw();return;
  }
  if(draft.step===1) {
    const hasLat=draft.lat!==''&&draft.lat!==null&&draft.lat!==undefined;
    const hasLon=draft.lon!==''&&draft.lon!==null&&draft.lon!==undefined;
    if(hasLat!==hasLon)throw new Error('Enter both latitude and longitude, or leave both blank.');
    if(hasLat){
      const la=Number(draft.lat),lo=Number(draft.lon);
      if(!Number.isFinite(la)||!Number.isFinite(lo)||Math.abs(la)>90||Math.abs(lo)>180)throw new Error('Enter valid coordinates (latitude -90..90, longitude -180..180).');
    }
    if(draft.occurred && Number.isNaN(Date.parse(draft.occurred)))throw new Error('Enter a valid observation date and time.');
    draft.step=2;redraw();return;
  }
  const {image,privatePhoto,kind,title,description,features,area,lat,lon,requestId,scanReceipt}=draft;
  let occurredIso=null;
  if(draft.occurred){
    const parsed=new Date(draft.occurred);
    if(Number.isNaN(parsed.getTime()))throw new Error('Invalid observation time.');
    occurredIso=parsed.toISOString();
  }
  const data={image,privatePhoto,kind,title:title.trim(),description:description.trim(),features,area,lat,lon,requestId,scanReceipt,private:draft.private,occurred:occurredIso};
  const result=await api('reports'+(existing?'/'+existing:''),data,existing?'PUT':'POST');
  clearDraft();toast('Report stored. Matching complete.');location.hash='report-detail/'+result.id;
}
