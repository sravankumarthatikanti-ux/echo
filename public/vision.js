import { api, esc, icon, btn, pill, heading, photo } from './ui.js';
import { prepareImage } from './report.js';

const DNA_FIELDS = [
  ['category', 'Category'],
  ['brand', 'Recognizable brand'],
  ['model', 'Model / variant'],
  ['colour', 'Colour'],
  ['material', 'Material'],
  ['shape', 'Shape / form'],
  ['damage', 'Visible damage'],
  ['scratches', 'Scratches / scuffs'],
  ['stickers', 'Stickers / decals'],
  ['engravings', 'Engravings / monograms'],
  ['markings', 'Distinctive markings'],
  ['accessories', 'Accessories']
];

let visionState = {
  tab: 'inspect',
  photo: null,
  analysis: null,
  editedFeatures: {},
  analyzing: false,
  error: null,
  compare: {
    lostId: '',
    foundId: '',
    lostPhoto: null,
    foundPhoto: null,
    running: false,
    result: null,
    error: null
  }
};

export function resetVision() {
  visionState.photo = null;
  visionState.analysis = null;
  visionState.editedFeatures = {};
  visionState.error = null;
  visionState.compare.result = null;
  visionState.compare.error = null;
}

export function getVisionCarryover() {
  if (!visionState.photo || !visionState.analysis) return null;
  const features = Object.fromEntries(
    Object.entries(visionState.editedFeatures)
      .map(([k, v]) => [k, String(v || '').trim()])
      .filter(([, v]) => v)
  );
  return {
    image: visionState.photo,
    features,
    suggestions: visionState.analysis.features || {},
    source: visionState.analysis.origin + ' · ' + visionState.analysis.image.width + ' × ' + visionState.analysis.image.height + ' px',
    uncertain: visionState.analysis.uncertain || [],
    scanReceipt: visionState.analysis.scanReceipt
  };
}

function bboxOverlay(analysis) {
  const b = analysis?.bbox;
  if (!Array.isArray(b) || b.length !== 4) return '';
  const [ymin, xmin, ymax, xmax] = b;
  const top = (ymin / 10).toFixed(2);
  const left = (xmin / 10).toFixed(2);
  const height = ((ymax - ymin) / 10).toFixed(2);
  const width = ((xmax - xmin) / 10).toFixed(2);
  return `<svg class="bbox-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Detected object bounding box">
    <rect x="${left}" y="${top}" width="${width}" height="${height}" vector-effect="non-scaling-stroke"/>
  </svg><span class="bbox-tag" style="top:${top}%;left:${left}%">Localized object</span>`;
}

function renderInspectPanel(state) {
  const live = state.visionInfo?.available;
  const a = visionState.analysis;
  const statusPill = live
    ? pill('Live Gemini Vision · ' + state.visionInfo.model, 'good')
    : pill('Offline Pixel Mode · GEMINI_API_KEY not set', 'warn');

  const telemetry = a?.image
    ? `<div class="telemetry-grid">
        <div><small>Resolution</small><strong>${a.image.width} × ${a.image.height} px</strong></div>
        <div><small>Aspect ratio</small><strong>${a.image.aspectRatio}</strong></div>
        <div><small>Payload</small><strong>${Math.round(a.image.bytes / 1024)} KB JPEG</strong></div>
        <div><small>Mean tone</small><strong><i class="swatch" style="background:${esc(a.image.meanColour)}"></i>${esc(a.image.meanColour)} (${a.image.luminance}% lum)</strong></div>
      </div>`
    : '';

  const uncertainHtml = a?.uncertain?.length
    ? `<div class="callout-box warn"><strong>Uncertain observations (excluded until confirmed)</strong><ul>${a.uncertain.map(item => `<li>${esc(item)}</li>`).join('')}</ul></div>`
    : '';

  const modeNotice = a
    ? (a.mode === 'live'
        ? `<div class="callout-box good"><strong>Live Gemini observation extracted</strong><p>${esc(a.origin)}. Review and confirm any trait before filing a report.</p></div>`
        : `<div class="callout-box warn"><strong>${a.mode === 'fallback' ? 'AI provider fallback' : 'Offline mode active'}</strong><p>${esc(a.origin)}. No AI object labels were fabricated; enter or edit observed Object DNA manually below.</p></div>`)
    : '';

  const dnaForm = a
    ? `<div class="dna-grid">${DNA_FIELDS.map(([key, label]) => `
        <label class="field">
          <span>${esc(label)}</span>
          <input data-vision-field="${key}" value="${esc(visionState.editedFeatures[key] ?? '')}" maxlength="250" placeholder="${live ? 'Not clearly visible' : 'Enter if observed'}">
        </label>`).join('')}
      </div>
      <div class="actions block">
        ${btn('File Lost Report with Object DNA', 'vision-file:lost', 'primary', 'scan-search')}
        ${btn('File Found Report with Object DNA', 'vision-file:found', '', 'scan-line')}
        ${btn('Clear', 'vision-clear', '', 'x')}
      </div>`
    : `<div class="empty">${icon('scan-eye', 30)}<h3>Upload any object photograph</h3><p>ECHO Vision inspects category, colour, material, brand, scratches, damage, stickers, engravings and bounding localization when Gemini Vision is active, or reports honest pixel telemetry offline.</p></div>`;

  return `<div class="pagegrid">
    <section class="panel">
      <div class="rowhead"><h2>Photograph intake</h2>${statusPill}</div>
      <label class="drop ${visionState.analyzing ? 'busy' : ''}">
        <input type="file" id="vision-upload" accept="image/jpeg,image/png,image/webp" aria-label="Upload photograph for ECHO Vision analysis" ${visionState.analyzing ? 'disabled' : ''}>
        ${visionState.photo
          ? `<div class="vision-stage"><img src="${esc(visionState.photo)}" alt="Uploaded object for inspection">${bboxOverlay(a)}</div>`
          : icon('image-plus', 28)}
        <span>${visionState.analyzing ? 'Analyzing photograph with SPECTRE…' : 'Drop an unseen photograph or click to select'}</span>
        <small>JPG, PNG or WebP · resized client-side up to 12 MB</small>
      </label>
      ${visionState.error ? `<p class="formerror block" role="alert">${esc(visionState.error)}</p>` : ''}
      ${telemetry}
    </section>
    <section class="panel">
      <div class="rowhead"><h2>Extracted Object DNA</h2>${a ? pill(a.mode === 'live' ? 'AI-assisted' : 'Manual / Telemetry', a.mode === 'live' ? 'good' : 'warn') : ''}</div>
      ${modeNotice}
      ${uncertainHtml}
      ${dnaForm}
    </section>
  </div>`;
}

function renderComparePanel(state) {
  const lostReports = state.reports.filter(r => r.kind === 'lost' && r.hasImage);
  const foundReports = state.reports.filter(r => r.kind === 'found' && r.hasImage);
  const c = visionState.compare;
  const lostObj = lostReports.find(r => r.id === c.lostId);
  const foundObj = foundReports.find(r => r.id === c.foundId);
  const res = c.result;

  const resultHtml = res ? `<section class="panel wide stack">
    <div class="rowhead"><h2>Visual &amp; semantic evidence comparison</h2>${pill(res.mode === 'live' ? 'Live Gemini · ' + res.model : 'Offline Telemetry + DNA', res.mode === 'live' ? 'good' : 'warn')}</div>
    <p>${esc(res.summary)}</p>
    ${res.telemetry?.lost && res.telemetry?.found ? `<div class="telemetry-grid">
      <div><small>Lost image</small><strong>${res.telemetry.lost.width}×${res.telemetry.lost.height} · <i class="swatch" style="background:${esc(res.telemetry.lost.meanColour)}"></i>${esc(res.telemetry.lost.meanColour)}</strong></div>
      <div><small>Found image</small><strong>${res.telemetry.found.width}×${res.telemetry.found.height} · <i class="swatch" style="background:${esc(res.telemetry.found.meanColour)}"></i>${esc(res.telemetry.found.meanColour)}</strong></div>
      <div><small>Luminance delta</small><strong>${res.telemetry.delta.luminanceDiff}%</strong></div>
      <div><small>Aspect ratio delta</small><strong>${res.telemetry.delta.aspectDiff}</strong></div>
    </div>` : ''}
    ${res.semantic ? `<div class="listrow"><span>Deterministic Object DNA + Context Score</span><strong>${res.semantic.score}%</strong></div>` : ''}
    ${res.available ? `<div class="pagegrid">
      <div><h3>Visual similarities</h3>${res.similarities.length ? `<ul>${res.similarities.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">None reported.</p>'}</div>
      <div><h3>Visual differences</h3>${res.differences.length ? `<ul>${res.differences.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">None reported.</p>'}</div>
    </div>
    ${res.uncertain.length ? `<div class="callout-box warn"><strong>Uncertain visual details</strong><ul>${res.uncertain.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}` : ''}
  </section>` : '';

  return `<div class="stack">
    <section class="panel">
      <h2>Compare lost &amp; found photographs</h2>
      <p>Select two filed reports with photos, or upload two photographs directly to compare visual and semantic evidence.</p>
      <div class="formgrid block">
        <label class="field"><span>Lost report photograph</span>
          <select id="cmp-lost"><option value="">Select a lost report…</option>${lostReports.map(r => `<option value="${esc(r.id)}" ${c.lostId === r.id ? 'selected' : ''}>${esc(r.title)} (${esc(r.id)})</option>`).join('')}</select>
        </label>
        <label class="field"><span>Found report photograph</span>
          <select id="cmp-found"><option value="">Select a found report…</option>${foundReports.map(r => `<option value="${esc(r.id)}" ${c.foundId === r.id ? 'selected' : ''}>${esc(r.title)} (${esc(r.id)})</option>`).join('')}</select>
        </label>
        <label class="field"><span>Or upload lost photograph</span><input type="file" id="cmp-lost-file" accept="image/jpeg,image/png,image/webp"></label>
        <label class="field"><span>Or upload found photograph</span><input type="file" id="cmp-found-file" accept="image/jpeg,image/png,image/webp"></label>
      </div>
      <div class="pagegrid block">
        <div class="compare-preview">${c.lostPhoto ? `<img class="photo" src="${esc(c.lostPhoto)}" alt="Uploaded lost photo">` : lostObj ? photo(lostObj) : '<div class="missingphoto"><span>No lost photo selected</span></div>'}</div>
        <div class="compare-preview">${c.foundPhoto ? `<img class="photo" src="${esc(c.foundPhoto)}" alt="Uploaded found photo">` : foundObj ? photo(foundObj) : '<div class="missingphoto"><span>No found photo selected</span></div>'}</div>
      </div>
      ${c.error ? `<p class="formerror block" role="alert">${esc(c.error)}</p>` : ''}
      <div class="actions block">${btn(c.running ? 'Comparing photographs…' : 'Compare visual evidence', 'vision-compare', 'primary', 'scan-eye')}</div>
    </section>
    ${resultHtml}
  </div>`;
}

export function visionView(state) {
  return heading('SPECTRE · Visual Intelligence', 'ECHO Vision', 'Analyze unseen object photographs, inspect Object DNA, and compare lost and found visual evidence.') +
    `<div class="tabs" role="tablist" aria-label="ECHO Vision modes">
      <button role="tab" aria-selected="${visionState.tab === 'inspect'}" data-action="vision-tab:inspect">Inspect Photo &amp; Object DNA</button>
      <button role="tab" aria-selected="${visionState.tab === 'compare'}" data-action="vision-tab:compare">Compare Lost &amp; Found Photos</button>
    </div>` +
    (visionState.tab === 'inspect' ? renderInspectPanel(state) : renderComparePanel(state));
}

export function setVisionTab(tab) {
  visionState.tab = tab === 'compare' ? 'compare' : 'inspect';
}

export function updateVisionField(field, value) {
  visionState.editedFeatures[field] = value;
}

export async function handleVisionFile(input, redraw) {
  const file = input.files?.[0];
  if (!file) return;
  if (input.id === 'vision-upload') {
    visionState.error = null;
    visionState.analyzing = true;
    redraw();
    try {
      const dataUri = await prepareImage(file);
      visionState.photo = dataUri;
      const result = await api('analyse', { photo: dataUri });
      visionState.analysis = result;
      visionState.editedFeatures = { ...(result.features || {}) };
    } catch (err) {
      visionState.error = err.message;
    } finally {
      visionState.analyzing = false;
      input.value = '';
      redraw();
    }
    return;
  }
  try {
    const dataUri = await prepareImage(file);
    if (input.id === 'cmp-lost-file') { visionState.compare.lostPhoto = dataUri; visionState.compare.lostId = ''; }
    if (input.id === 'cmp-found-file') { visionState.compare.foundPhoto = dataUri; visionState.compare.foundId = ''; }
    visionState.compare.error = null;
  } catch (err) {
    visionState.compare.error = err.message;
  } finally {
    input.value = '';
    redraw();
  }
}

export function handleVisionSelect(id, value, redraw) {
  if (id === 'cmp-lost') { visionState.compare.lostId = value; visionState.compare.lostPhoto = null; }
  if (id === 'cmp-found') { visionState.compare.foundId = value; visionState.compare.foundPhoto = null; }
  visionState.compare.error = null;
  redraw();
}

export async function runVisionCompare(redraw) {
  const c = visionState.compare;
  c.error = null;
  c.running = true;
  redraw();
  try {
    let payload;
    if (c.lostId && c.foundId) payload = { lostId: c.lostId, foundId: c.foundId };
    else if (c.lostPhoto && c.foundPhoto) payload = { lostPhoto: c.lostPhoto, foundPhoto: c.foundPhoto };
    else throw new Error('Select two filed reports with photos or upload both lost and found photographs.');
    c.result = await api('vision/compare', payload);
  } catch (err) {
    c.error = err.message;
  } finally {
    c.running = false;
    redraw();
  }
}
