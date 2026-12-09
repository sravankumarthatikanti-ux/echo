export const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export const icon=(name,size=18)=>`<svg class="icon" width="${size}" height="${size}" aria-hidden="true"><use href="/assets/icons.svg#${name}"/></svg>`;
export const brand=()=>`<a class="brand" href="#home" aria-label="ECHO home"><img src="/assets/echo.svg" alt="">ECHO</a>`;
export const btn=(label,action,style='',glyph='arrow-right')=>`<button type="button" class="button ${style}" data-action="${esc(action)}">${glyph?icon(glyph,16):''}${esc(label)}</button>`;
export const pill=(label,type='')=>`<span class="pill ${type}">${esc(label)}</span>`;
export const stamp=value=>value?new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'Unspecified';
export const empty=(glyph,title,body,action='')=>`<div class="empty">${icon(glyph,30)}<h3>${esc(title)}</h3><p>${esc(body)}</p>${action}</div>`;
export const heading=(kicker,title,desc='')=>`<div class="pagehead"><div class="eyebrow"><span></span>${esc(kicker)}</div><h1>${esc(title)}</h1>${desc?`<p>${esc(desc)}</p>`:''}</div>`;
export const photo=(report,cls='')=>report?.hasImage?`<img class="photo ${cls}" src="/api/reports/${esc(report.id)}/photo" alt="${esc(report.title)}">`:`<div class="missingphoto ${cls}">${icon('image',30)}<span>No public image</span></div>`;
export const getReport=(state,identity)=>state.reports.find(row=>row.id===identity);
export async function api(path,data,method) {
  const response=await fetch('/api/'+path,{method:method||(data===undefined?'GET':'POST'),headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  let result;
  try{result=await response.json();}catch{throw new Error('Unexpected server response. Please retry.');}
  if(!response.ok) throw Object.assign(new Error(result.error||'Request failed.'),{status:response.status});
  return result;
}
export function toast(message) {
  const node=document.querySelector('#toast');node.textContent=message;node.classList.add('show');
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.classList.remove('show'),4800);
}
let lastFocus=null;
export function modal(title,html) {
  const dialog=document.querySelector('#dialog');
  if(!dialog.open) lastFocus=document.activeElement;
  dialog.innerHTML=`<div class="dialoghead"><h2>${esc(title)}</h2><button data-action="dismiss" class="iconbtn" aria-label="Close">${icon('x')}</button></div>${html}`;
  if(!dialog.open) dialog.showModal();
}
export function close(){
  const dialog=document.querySelector('#dialog');
  if(dialog.open) dialog.close();
  dialog.replaceChildren();
  if(lastFocus && typeof lastFocus.focus==='function'){try{lastFocus.focus();}catch{}}
  lastFocus=null;
}
export const agents=[
  ['SPECTRE','Vision (Gemini optional)','scan-eye','Extracts visible Object DNA & uncertain cues from public photos when Gemini Vision is configured; falls back to pixel telemetry offline.'],
  ['RADAR','Matching (Deterministic)','radar','Ranks candidate pairs using weighted Object DNA cosine similarity, normalized description tokens, proximity and time.'],
  ['CHRONOS','Timeline & Distance (Deterministic)','clock-3','Computes elapsed hours and Haversine area distance, flagging timeline conflicts where found precedes lost.'],
  ['ORACLE','Verification (Gemini optional)','fingerprint','Plans blind evidence questions and evaluates claimant testimony against sealed records (or local word overlap offline).'],
  ['SENTINEL','Trust & Competing Claims (Deterministic)','shield-check','Detects contradictory answers, revised statements, timeline conflicts and competing claims for custodian review.'],
  ['HERMES','Recovery & Notices (Deterministic)','key-round','Delivers in-app notifications and issues/redeems 15-minute single-use AES-256-GCM pickup credentials.']
];
