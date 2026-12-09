import {btn,esc,icon,photo,pill,stamp} from './ui.js';

function specimen(report,trait){
  const value=trait?(report.kind==='lost'?trait.left:trait.right):'No comparable observations';
  return `<article class="specimen"><header class="spec-head"><span class="mono">${esc(report.kind.toUpperCase())} REPORT</span><span class="caseid">${esc(report.id)}</span></header>
  <button type="button" class="caseimage" data-action="zoom:${report.id}" aria-label="Inspect ${report.kind} photograph"><span class="evidence-frame">${photo(report)}</span><span class="zoomtag">${icon('maximize-2',13)} Inspect</span></button>
  <div class="spec-info"><small>${esc(report.area||'Area unavailable')} · ${stamp(report.occurred)}</small><strong id="trait-${report.kind}">${esc(trait?trait.name+' / '+value:value)}</strong><span class="caseid">${esc(report.origin)}</span></div></article>`;
}
export function comparison(match,lost,found,visualResult=null){
  const {observations,parts,reason}=match.detail;
  const selected=observations.findIndex(trait=>trait.name==='markings');
  const first=observations[Math.max(0,selected)];
  const available=parts.filter(part=>part.score!==null).length;
  const pair=lost.hasImage && found.hasImage;
  const visualHtml=visualResult?`<div class="panel block stack"><div class="rowhead"><strong>Visual comparison evidence</strong>${pill(visualResult.mode==='live'?'Live Gemini · '+visualResult.model:'Offline Pixel + Object DNA',visualResult.mode==='live'?'good':'warn')}</div><p>${esc(visualResult.summary)}</p>${visualResult.telemetry?.lost && visualResult.telemetry?.found?`<div class="telemetry-grid"><div><small>Lost tone</small><strong><i class="swatch" style="background:${esc(visualResult.telemetry.lost.meanColour)}"></i>${esc(visualResult.telemetry.lost.meanColour)} (${visualResult.telemetry.lost.width}×${visualResult.telemetry.lost.height})</strong></div><div><small>Found tone</small><strong><i class="swatch" style="background:${esc(visualResult.telemetry.found.meanColour)}"></i>${esc(visualResult.telemetry.found.meanColour)} (${visualResult.telemetry.found.width}×${visualResult.telemetry.found.height})</strong></div><div><small>Luminance delta</small><strong>${visualResult.telemetry.delta.luminanceDiff}%</strong></div><div><small>Aspect delta</small><strong>${visualResult.telemetry.delta.aspectDiff}</strong></div></div>`:''}${visualResult.available?`<div class="pagegrid"><div><h4>Visual similarities</h4><ul>${(visualResult.similarities||[]).map(s=>`<li>${esc(s)}</li>`).join('')||'<li>None noted</li>'}</ul></div><div><h4>Visual differences</h4><ul>${(visualResult.differences||[]).map(s=>`<li>${esc(s)}</li>`).join('')||'<li>None noted</li>'}</ul></div></div>${visualResult.uncertain?.length?`<div class="callout-box warn"><strong>Uncertain cues</strong><ul>${visualResult.uncertain.map(s=>`<li>${esc(s)}</li>`).join('')}</ul></div>`:''}`:''}</div>`:'';
  return `<section class="bench" aria-label="Evidence workbench">
    <div class="bench-header"><div><small class="eyebrow">OBJECT DNA</small><h2>Evidence workbench</h2></div>
    ${pair?`<div class="viewtoggle" role="group" aria-label="Comparison view"><button type="button" data-action="benchmode:pair" aria-pressed="true">Side by side</button><button type="button" data-action="benchmode:wipe" aria-pressed="false">Photo wipe</button></div>`:''}</div>
    <div class="caseboard" id="benchpair">${specimen(lost,first)}<div class="bench-score"><div class="meter" style="--score:${match.score}%"><div><strong>${match.score}%</strong><small>SIMILARITY</small></div></div><small class="muted">${available} of ${parts.length} signals</small></div>${specimen(found,first)}</div>
    ${pair?`<div id="benchwipe" hidden><div class="wipephotos">${photo(found)}<div class="wipetop">${photo(lost)}</div><div class="wipecursor"></div><span class="wipelabel">Lost</span><span class="wipelabel right">Found</span></div><label class="wiperange"><span>Photo divider</span><input id="wipe-position" type="range" min="0" max="100" value="50" aria-label="Photo divider"><output for="wipe-position">50%</output></label><p class="hint">Drag the divider to compare both photographs at their original angles.</p></div>`:''}
    <div class="traitdeck"><div class="rowhead"><strong>Compare a characteristic</strong><output id="agreement" aria-live="polite">${first?first.score+'% agreement':'No shared traits'}</output></div>
    <div class="traitstrip" aria-label="Compare a characteristic">${observations.map((trait,index)=>`<button type="button" aria-pressed="${trait===first}" data-action="comparetrait:${index}">${esc(trait.name)}</button>`).join('')}</div></div>
    <div class="bench-summary"><p>${esc(reason)}</p><div class="actions">${pair?btn('Compare photos (SPECTRE)','casevision:'+match.id,'','scan-eye'):''}${found.status==='open' && lost.status==='open'?btn('Initiate Ownership Investigation','claim:'+match.id,'primary','fingerprint'):pill('Pickup '+found.status,'good')}</div></div>${visualHtml}</section>`;
}
export function switchMode(mode){
  const wipe=mode==='wipe';
  const pair=document.querySelector('#benchpair'),wipeBox=document.querySelector('#benchwipe'),deck=document.querySelector('.traitdeck');
  if(!pair||!wipeBox)return;
  pair.hidden=wipe;
  wipeBox.hidden=!wipe;
  if(deck)deck.hidden=wipe;
  for(const button of document.querySelectorAll('.viewtoggle button'))button.setAttribute('aria-pressed',String(button.dataset.action==='benchmode:'+mode));
}
export function setDivider(value){
  const wp=document.querySelector('.wipephotos'),out=document.querySelector('.wiperange output');
  if(wp)wp.style.setProperty('--divider',value+'%');
  if(out)out.textContent=value+'%';
}
export function watchPhotographs(){
  for(const frame of document.querySelectorAll('.specimen .evidence-frame')){
    const image=frame.querySelector('img');
    if(!image)continue;
    frame.setAttribute('aria-busy','true');
    image.decode().catch(()=>{
      frame.textContent='Photograph unavailable. Reopen the case to retry.';
    }).finally(()=>frame.setAttribute('aria-busy','false'));
  }
}
