// Idea Board front end. Plain JS, no build step.
const S = { data: null, view: { type: 'all' }, tab: 'ideas', filter: 'todo', q: '', scope: 'space' };

const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (/^(https?:|\/uploads\/|\/ideas-file\/|data:image\/)/.test(u || '') ? u : '');
async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Request failed');
  return j;
}
async function refresh() { S.data = await api('/api/state'); render(); }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200); }

// ---------- helpers ----------
const space = () => S.data.spaces.find(s => s.id === S.view.id);
const decision = it => S.data.decisions[it.id];
function inSpace(it, sp) {
  if (!sp) return false;
  return it.spaceId === sp.id || (S.data.assignments[it.id] || []).includes(sp.id) ||
    (it.space && it.space.toLowerCase() === sp.name.toLowerCase());
}
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/(es|s)$/, '');
function findInInventory(name) {
  const n = norm(name);
  if (!n) return null;
  return S.data.inventory.find(x => { const m = norm(x.name); return m === n || m.includes(n) || n.includes(m); }) || null;
}
const onHand = inv => inv && (inv.qty === '' || inv.qty == null || inv.qty > 0);

// ---------- sidebar ----------
function renderSidebar() {
  const counts = sp => S.data.items.filter(i => inSpace(i, sp)).length;
  const row = sp => `<button class="nav-item ${S.view.type === 'space' && S.view.id === sp.id ? 'active' : ''}" data-space="${sp.id}"><span>${esc(sp.name)}</span><span class="count">${counts(sp) || ''}</span></button>`;
  $('#rooms').innerHTML = S.data.spaces.filter(s => s.kind === 'room').map(row).join('') || '<div class="hint" style="padding:4px 10px">No rooms yet</div>';
  $('#projects').innerHTML = S.data.spaces.filter(s => s.kind === 'project').map(row).join('') || '<div class="hint" style="padding:4px 10px">No projects yet</div>';
  document.querySelectorAll('.nav-item[data-view]').forEach(b => b.classList.toggle('active', S.view.type === b.dataset.view));
}

// ---------- main ----------
function render() {
  const h = S.view.type === 'space' ? `#space/${S.view.id}/${S.tab}` : '#' + S.view.type;
  if (location.hash !== h) history.replaceState(null, '', h);
  renderSidebar();
  if (S.view.type === 'space' && !space()) S.view = { type: 'all' };
  if (S.view.type === 'inventory') return renderInventory();
  if (S.view.type === 'all') return renderAll();
  renderSpace();
}

function filterBar(list) {
  const n = v => list.filter(i => (v === 'todo' ? !decision(i) : decision(i)?.verdict === v)).length;
  return `<div class="toolbar">
    ${['todo', 'keep', 'toss'].map(f => `<button class="pill ${S.filter === f ? 'active' : ''}" data-filter="${f}">${{ todo: 'To sort', keep: 'Kept', toss: 'Tossed' }[f]} · ${n(f)}</button>`).join('')}
    <button class="pill ${S.filter === 'all' ? 'active' : ''}" data-filter="all">Everything · ${list.length}</button>
    <span class="spacer"></span>
    <input class="search" id="q" placeholder="Search ideas" value="${esc(S.q)}">
  </div>`;
}
function applyFilter(list) {
  const q = S.q.toLowerCase();
  return list.filter(i => {
    if (S.filter === 'todo' && decision(i)) return false;
    if ((S.filter === 'keep' || S.filter === 'toss') && decision(i)?.verdict !== S.filter) return false;
    if (q && !(i.title + ' ' + i.summary + ' ' + (i.tags || []).join(' ') + ' ' + (i.type || '')).toLowerCase().includes(q)) return false;
    return true;
  });
}

function card(it) {
  const d = decision(it);
  const img = safeUrl(it.image);
  const host = (() => { try { return new URL(it.url).hostname.replace(/^www\./, ''); } catch { return ''; } })();
  const mats = (it.materials || []).map(m => { const inv = findInInventory(m); return `<span class="${onHand(inv) ? 'have' : 'missing'}">${esc(m)}</span>`; }).join(', ');
  const alts = (it.alternatives || []).length ? `<div class="mat"><b>Swaps:</b> ${it.alternatives.map(a => `<span class="${onHand(findInInventory(a)) ? 'have' : ''}">${esc(a)}</span>`).join(', ')}</div>` : '';
  return `<article class="card ${d?.verdict === 'toss' ? 'tossed' : ''}" data-item="${esc(it.id)}">
    ${d ? `<div class="verdict ${d.verdict}-v">${d.verdict === 'keep' ? 'Kept' : 'Tossed'}${d.reason ? ': ' + esc(d.reason) : ''}</div>` : ''}
    ${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<div class="noimg">${esc(it.title)}</div>`}
    <div class="body">
      <div class="title">${esc(it.title)}</div>
      <div class="meta">${it.type ? `<span>${esc(it.type)}</span>` : ''}${host && safeUrl(it.url) ? `<a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(host)} ↗</a>` : ''}</div>
      ${it.summary ? `<div class="summary">${esc(it.summary.slice(0, 140))}${it.summary.length > 140 ? '…' : ''}</div>` : ''}
      ${mats ? `<div class="mat"><b>Materials:</b> ${mats}</div>` : ''}${alts}
      ${(it.tags || []).length ? `<div class="tags">${it.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="actions">
        <button class="keep" data-verdict="keep">${d?.verdict === 'keep' ? '✓ Kept' : 'Keep'}</button>
        <button class="toss" data-verdict="toss">${d?.verdict === 'toss' ? '✕ Tossed' : 'Toss'}</button>
        <button class="more" data-more title="More">⋯</button>
      </div>
    </div>
  </article>`;
}
const board = list => list.length ? `<div class="board">${list.map(card).join('')}</div>` : `<div class="empty">Nothing here yet. Drop an image or paste a link to pin something.</div>`;
const addBar = () => `<div class="addbar"><input id="addlink" placeholder="Paste a link (Pinterest, YouTube tutorial, blog, image URL) and press Enter"><button class="btn secondary" id="pickfile">Upload image</button><input type="file" id="file" accept="image/*" multiple hidden></div>`;

function renderAll() {
  const list = S.data.items;
  $('#main').innerHTML = `
    <div class="page-head"><div><div class="kind">Everything you've saved</div><h1>All saved ideas</h1></div></div>
    <p class="learn-note">Reading ${S.data.items.filter(i => i.source === 'ideas-folder').length} notes from <code>${esc(S.data.ideasDir)}</code>, plus ${S.data.items.filter(i => i.source === 'pin').length} pins you added here.</p>
    ${addBar()}${filterBar(list)}${board(applyFilter(list))}`;
}

function renderSpace() {
  const sp = space();
  const tabs = ['ideas', 'mockups'].concat(sp.kind === 'project' ? ['materials'] : []);
  if (!tabs.includes(S.tab)) S.tab = 'ideas';
  const head = `<div class="page-head"><div><div class="kind">${sp.kind === 'project' ? 'DIY project' : 'Room'}</div><h1>${esc(sp.name)}</h1></div>
    <div><button class="btn secondary small" id="rename">Rename</button> <button class="btn danger small" id="delspace">Delete</button></div></div>
    <textarea class="notes" id="spnotes" rows="1" placeholder="Add a note: size, budget, what you want it to feel like…">${esc(sp.notes)}</textarea>
    <div class="tabs">${tabs.map(t => `<button class="tab ${S.tab === t ? 'active' : ''}" data-tab="${t}">${{ ideas: 'Ideas', mockups: 'Mockups', materials: 'Materials' }[t]}</button>`).join('')}</div>`;
  let body = '';
  if (S.tab === 'ideas') {
    const list = S.scope === 'space' ? S.data.items.filter(i => inSpace(i, sp)) : S.data.items;
    body = addBar() + `<div class="toolbar"><button class="pill ${S.scope === 'space' ? 'active' : ''}" data-scope="space">In ${esc(sp.name)}</button><button class="pill ${S.scope === 'all' ? 'active' : ''}" data-scope="all">Browse all saved ideas</button></div>` + filterBar(list) + board(applyFilter(list));
  } else if (S.tab === 'mockups') body = renderMockups(sp);
  else body = renderMaterials(sp);
  $('#main').innerHTML = head + body;
}

// ---------- mockups ----------
function renderMockups(sp) {
  const ms = S.data.mockups.filter(m => m.spaceId === sp.id).slice().reverse();
  const nDec = Object.values(S.data.decisions).length;
  const byId = Object.fromEntries(S.data.items.map(i => [i.id, i]));
  const mk = m => {
    const imgs = m.itemIds.map(i => byId[i]).filter(Boolean);
    const cells = Array.from({ length: 5 }, (_, k) => imgs[k] ? `<div style="background-image:url('${esc(safeUrl(imgs[k].image))}')" title="${esc(imgs[k].title)}"></div>` : `<div style="background:${m.palette.colors[k % 5]}"></div>`).join('');
    return `<section class="mockup" data-mockup="${m.id}">
      <div class="mockup-head"><h3>Version ${m.version}</h3><span class="kind">${new Date(m.at).toLocaleString()} · learned from ${m.basedOn.decisions} keep/toss reasons</span></div>
      <div class="collage">${cells}</div>
      <div class="swatches">${m.palette.colors.map(c => `<span style="background:${c}" title="${c}"></span>`).join('')}</div>
      <div class="kind">${esc(m.palette.name)} palette${m.rules.tags.length ? ' · ' + m.rules.tags.map(esc).join(', ') : ''}</div>
      <div class="rules"><div><h5>More of</h5>${m.rules.more.length ? `<ul>${m.rules.more.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : '<span class="muted">Keep a few ideas to teach it</span>'}</div>
        <div><h5>Less of</h5>${m.rules.less.length ? `<ul>${m.rules.less.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : '<span class="muted">Toss a few ideas to teach it</span>'}</div></div>
      <div class="prompt"><p>${esc(m.prompt)}</p><button class="btn small secondary" data-copy>Copy</button></div>
      <div class="actions" style="max-width:320px">
        <button class="keep" data-mverdict="keep">${m.verdict === 'keep' ? '✓ Kept' : 'Keep'}</button>
        <button class="toss" data-mverdict="toss">${m.verdict === 'toss' ? '✕ Tossed' : 'Toss'}</button>
      </div>
      ${m.verdict ? `<div class="kind" style="margin-top:8px">${m.verdict === 'keep' ? 'Kept' : 'Tossed'}${m.reason ? ': ' + esc(m.reason) : ''}</div>` : ''}
    </section>`;
  };
  return `<p class="learn-note">Each mockup is built from the ideas you kept, steered by every reason you gave (${nDec} so far). Keep or toss a mockup with a reason too, and the next version leans further toward what you like. Copy the prompt into your favorite image generator for a photo-real render.</p>
    <div class="toolbar"><button class="btn" id="genmock">Generate mockup v${ms.length + 1}</button></div>
    ${ms.length ? ms.map(mk).join('') : '<div class="empty">No mockups yet. Keep and toss a few ideas, then generate your first one.</div>'}`;
}

// ---------- project materials ----------
function renderMaterials(sp) {
  const ideas = S.data.items.filter(i => inSpace(i, sp));
  const suggested = [...new Set(ideas.flatMap(i => i.materials || []))].filter(m => !sp.materials.some(x => norm(x.name) === norm(m)));
  const swaps = [...new Set(ideas.flatMap(i => i.alternatives || []))];
  const rows = sp.materials.map((m, k) => {
    const inv = findInInventory(m.name);
    const enough = inv && (m.qty === '' || inv.qty === '' || inv.qty >= m.qty);
    return `<tr data-k="${k}"><td><input value="${esc(m.name)}" data-f="name"></td><td style="width:90px"><input value="${esc(m.qty)}" data-f="qty" placeholder="qty"></td>
      <td>${inv ? `<span class="${enough && onHand(inv) ? 'have' : 'missing'}">${enough && onHand(inv) ? 'Have' : 'Low'}: ${esc(inv.qty)} ${esc(inv.unit)}${inv.location ? ' · ' + esc(inv.location) : ''}</span>` : '<span class="missing">Need to get</span>'}</td>
      <td style="width:40px"><button class="btn danger small" data-delmat="${k}">✕</button></td></tr>`;
  }).join('');
  const missing = sp.materials.filter(m => !onHand(findInInventory(m.name)));
  return `<div class="toolbar"><button class="btn secondary small" id="addmat">+ Add material</button>
      ${suggested.length ? `<button class="btn secondary small" id="pullmats">Pull ${suggested.length} from this project's ideas</button>` : ''}
      <span class="spacer"></span>${missing.length ? `<button class="btn small" id="copyshop">Copy shopping list (${missing.length})</button>` : ''}</div>
    ${swaps.length ? `<p class="learn-note">Swaps suggested by this project's ideas: ${swaps.map(a => onHand(findInInventory(a)) ? `<span class="have">${esc(a)} (you have this)</span>` : esc(a)).join(', ')}</p>` : ''}
    ${sp.materials.length ? `<table class="mats"><tr><th>Material</th><th>Qty</th><th>In your inventory</th><th></th></tr>${rows}</table>` : '<div class="empty">List what this project needs and it gets checked against your inventory.</div>'}`;
}
async function saveMats(sp) { await api('/api/space/materials', { spaceId: sp.id, materials: sp.materials }); }

// ---------- inventory ----------
function renderInventory() {
  const q = S.q.toLowerCase();
  const inv = S.data.inventory.filter(x => !q || (x.name + ' ' + x.location + ' ' + (x.tags || []).join(' ')).toLowerCase().includes(q));
  const projects = S.data.spaces.filter(s => s.kind === 'project' && s.materials.length);
  const ideaMats = S.data.items.filter(i => (i.materials || []).length && decision(i)?.verdict !== 'toss');
  const cover = list => { const have = list.filter(m => onHand(findInInventory(m)) ); return { have: have.length, total: list.length }; };
  const makes = [
    ...projects.map(p => ({ t: p.name, kind: 'Project', ...cover(p.materials.map(m => m.name)), missing: p.materials.map(m => m.name).filter(m => !onHand(findInInventory(m))), id: p.id })),
    ...ideaMats.map(i => ({ t: i.title, kind: 'Idea', ...cover(i.materials), missing: i.materials.filter(m => !onHand(findInInventory(m))) })),
  ].sort((a, b) => b.have / b.total - a.have / a.total).slice(0, 12);
  $('#main').innerHTML = `
    <div class="page-head"><div><div class="kind">What you have on hand</div><h1>Materials inventory</h1></div></div>
    <p class="learn-note">Log paint, fabric, wood, hardware and leftovers. Projects and ideas check against this list, and Idea Catcher's suggested swaps light up when you already own one.</p>
    <form class="inline" id="invform">
      <input name="name" placeholder="Material (e.g. sage chalk paint)" required>
      <input name="qty" placeholder="Qty" inputmode="decimal">
      <input name="unit" placeholder="Unit">
      <input name="location" placeholder="Where it lives">
      <input name="tags" placeholder="Tags, comma separated">
      <button class="btn">Add</button>
    </form>
    <div class="toolbar"><input class="search" id="q" placeholder="Search inventory" value="${esc(S.q)}"><span class="spacer"></span><span class="kind">${S.data.inventory.length} materials</span></div>
    ${inv.length ? `<div class="inv-grid">${inv.map(x => `<div class="inv ${x.qty !== '' && x.qty <= 0 ? 'low' : ''}" data-inv="${x.id}">
        <div class="thumb" style="${safeUrl(x.image) ? `background-image:url('${esc(x.image)}')` : ''}" data-invimg title="Drop or click to add a photo">${safeUrl(x.image) ? '' : esc((x.name[0] || '?').toUpperCase())}</div>
        <div><div class="name">${esc(x.name)}<button class="x" data-delinv title="Remove">✕</button></div><div class="sub">${[x.location, (x.tags || []).join(', ')].filter(Boolean).map(esc).join(' · ')}</div>
          <div class="qty"><button data-dq="-1">−</button><span>${x.qty === '' ? '–' : esc(x.qty)}</span><button data-dq="1">+</button><span class="sub" style="min-width:0">${esc(x.unit)}</span></div></div></div>`).join('')}</div>` : '<div class="empty">No materials yet.</div>'}
    <h2>What can I make with what I have?</h2>
    ${makes.length ? `<div class="make-list">${makes.map(m => `<div class="make" ${m.id ? `data-space="${m.id}" style="cursor:pointer"` : ''}><div class="bar"><i style="width:${Math.round(100 * m.have / m.total)}%"></i></div>
       <div><div class="t">${esc(m.t)} <span class="kind" style="display:inline">${m.kind}</span></div><div class="s">Have ${m.have} of ${m.total}${m.missing.length ? ' · need ' + m.missing.map(esc).join(', ') : ' · ready to make'}</div></div></div>`).join('')}</div>` : '<div class="empty">Add materials to a DIY project to see what you can start today.</div>'}
    <input type="file" id="invfile" accept="image/*" hidden>`;
}

// ---------- popovers ----------
function closePop() { $('#popover').hidden = true; }
function openPop(anchor, html) {
  const p = $('#popover');
  p.innerHTML = html; p.hidden = false;
  const r = anchor.getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(window.innerWidth - 312, r.left)) + 'px';
  const top = r.bottom + 8;
  p.style.top = (top + p.offsetHeight > window.innerHeight ? Math.max(8, r.top - p.offsetHeight - 8) : top) + 'px';
  p.querySelector('input')?.focus();
}
function askReason(anchor, verdict, onSave, current) {
  const past = S.data.reasons[verdict] || [];
  openPop(anchor, `<h4>${verdict === 'keep' ? 'Keep it. Why?' : 'Toss it. Why?'}</h4>
    <input type="text" id="reason" maxlength="60" placeholder="${verdict === 'keep' ? 'e.g. warm wood, cozy light' : 'e.g. too busy, too cold'}" value="${esc(current || '')}">
    ${past.length ? `<div class="chips">${past.map(r => `<button class="chip" data-chip="${esc(r)}">${esc(r)}</button>`).join('')}</div>` : '<div class="muted" style="margin-top:8px">Your reasons show up here as one-tap buttons next time.</div>'}
    <div class="row"><button class="btn danger small" id="clearv">Undo</button><button class="btn small" id="savev">Save</button></div>`);
  const p = $('#popover');
  const done = reason => { closePop(); onSave(reason); };
  p.querySelectorAll('[data-chip]').forEach(c => (c.onclick = () => done(c.dataset.chip)));
  $('#savev').onclick = () => done($('#reason').value);
  $('#reason').onkeydown = e => { if (e.key === 'Enter') done(e.target.value); if (e.key === 'Escape') closePop(); };
  $('#clearv').onclick = () => { closePop(); onSave(null); };
}

// ---------- events ----------
document.addEventListener('click', async e => {
  const t = e.target;
  if (!$('#popover').hidden && !t.closest('#popover') && !t.closest('[data-verdict],[data-more],[data-mverdict]')) closePop();
  const nav = t.closest('[data-view]');
  if (nav) { S.view = { type: nav.dataset.view }; S.q = ''; S.filter = 'todo'; return render(); }
  const sp = t.closest('[data-space]');
  if (sp) { S.view = { type: 'space', id: sp.dataset.space }; S.tab = 'ideas'; S.scope = 'space'; S.q = ''; S.filter = 'all'; return render(); }
  const add = t.closest('[data-add]');
  if (add) {
    const kind = add.dataset.add;
    const name = prompt(kind === 'room' ? 'Name the room or space (e.g. Lake house kitchen)' : 'Name the DIY project (e.g. Fluted nightstand)');
    if (name?.trim()) { await api('/api/space', { kind, name: name.trim() }); await refresh(); const s = S.data.spaces.at(-1); S.view = { type: 'space', id: s.id }; S.tab = 'ideas'; render(); }
    return;
  }
  if (t.dataset.tab) { S.tab = t.dataset.tab; return render(); }
  if (t.dataset.filter) { S.filter = t.dataset.filter; return render(); }
  if (t.dataset.scope) { S.scope = t.dataset.scope; return render(); }
  if (t.id === 'pickfile') return $('#file').click();
  if (t.id === 'rename') { const s = space(); const n = prompt('New name', s.name); if (n?.trim()) { await api('/api/space', { id: s.id, name: n.trim() }); refresh(); } return; }
  if (t.id === 'delspace') { const s = space(); if (confirm(`Delete "${s.name}"? Your ideas stay saved.`)) { await api('/api/space/delete', { id: s.id }); S.view = { type: 'all' }; refresh(); } return; }

  const cardEl = t.closest('[data-item]');
  if (cardEl && t.dataset.verdict) {
    const itemId = cardEl.dataset.item;
    const cur = S.data.decisions[itemId];
    askReason(t, t.dataset.verdict, async reason => {
      const spId = S.view.type === 'space' ? S.view.id : (cur?.spaceId || '');
      await api('/api/decide', reason === null ? { itemId } : { itemId, verdict: t.dataset.verdict, reason, spaceId: spId });
      if (reason !== null && spId && S.view.type === 'space') { const it = S.data.items.find(i => i.id === itemId); if (it && !inSpace(it, space())) await api('/api/assign', { itemId, spaceId: spId, on: true }); }
      refresh();
    }, cur?.verdict === t.dataset.verdict ? cur.reason : '');
    return;
  }
  if (cardEl && t.dataset.more !== undefined) {
    const itemId = cardEl.dataset.item;
    const it = S.data.items.find(i => i.id === itemId);
    const opts = S.data.spaces.map(s => `<button class="menu-item" data-assign="${s.id}">${inSpace(it, s) ? '✓ ' : ''}${esc(s.name)} <span class="muted">${s.kind === 'project' ? 'project' : 'room'}</span></button>`).join('');
    openPop(t, `<h4>Add to a room or project</h4>${opts || '<div class="muted">Create a room or project first with the + in the sidebar.</div>'}
      ${it.source === 'pin' ? '<div class="row"><button class="btn danger small" data-delitem>Delete pin</button></div>' : `<div class="muted" style="margin-top:8px">From ${esc(it.file)}</div>`}`);
    $('#popover').querySelectorAll('[data-assign]').forEach(b => (b.onclick = async () => { const s = S.data.spaces.find(x => x.id === b.dataset.assign); await api('/api/assign', { itemId, spaceId: s.id, on: !inSpace(it, s) }); closePop(); refresh(); }));
    const del = $('#popover').querySelector('[data-delitem]');
    if (del) del.onclick = async () => { await api('/api/item/delete', { id: itemId }); closePop(); refresh(); };
    return;
  }

  // mockups
  if (t.id === 'genmock') { t.disabled = true; await api('/api/mockup', { spaceId: S.view.id }); toast('New mockup generated'); return refresh(); }
  const mEl = t.closest('[data-mockup]');
  if (mEl && t.dataset.copy !== undefined) { navigator.clipboard?.writeText(mEl.querySelector('.prompt p').textContent); return toast('Prompt copied'); }
  if (mEl && t.dataset.mverdict) {
    const m = S.data.mockups.find(x => x.id === mEl.dataset.mockup);
    askReason(t, t.dataset.mverdict, async reason => { await api('/api/mockup/decide', { id: m.id, verdict: reason === null ? null : t.dataset.mverdict, reason: reason || '' }); refresh(); }, m.reason);
    return;
  }

  // project materials
  if (t.id === 'addmat') { const s = space(); s.materials.push({ name: 'New material', qty: '' }); await saveMats(s); return refresh(); }
  if (t.id === 'pullmats') {
    const s = space();
    const have = new Set(s.materials.map(m => norm(m.name)));
    for (const i of S.data.items.filter(i => inSpace(i, s))) for (const m of i.materials || []) if (!have.has(norm(m))) { have.add(norm(m)); s.materials.push({ name: m, qty: '' }); }
    await saveMats(s); return refresh();
  }
  if (t.dataset.delmat) { const s = space(); s.materials.splice(Number(t.dataset.delmat), 1); await saveMats(s); return refresh(); }
  if (t.id === 'copyshop') {
    const s = space();
    const list = s.materials.filter(m => !onHand(findInInventory(m.name))).map(m => `- ${m.name}${m.qty !== '' ? ' x' + m.qty : ''}`).join('\n');
    navigator.clipboard?.writeText(`${s.name} shopping list\n${list}`); return toast('Shopping list copied');
  }

  // inventory
  const invEl = t.closest('[data-inv]');
  if (invEl) {
    const x = S.data.inventory.find(i => i.id === invEl.dataset.inv);
    if (t.dataset.dq) { const q = (x.qty === '' ? 0 : Number(x.qty)) + Number(t.dataset.dq); await api('/api/inventory', { ...x, qty: Math.max(0, q), tags: x.tags.join(',') }); return refresh(); }
    if (t.dataset.delinv !== undefined) { await api('/api/inventory/delete', { id: x.id }); return refresh(); }
    if (t.dataset.invimg !== undefined) { S.invTarget = x.id; return $('#invfile').click(); }
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'q') {
    S.q = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos);
  }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'spnotes') { await api('/api/space', { id: S.view.id, notes: t.value }); S.data.spaces.find(s => s.id === S.view.id).notes = t.value; }
  if (t.dataset.f) {
    const s = space(); const k = Number(t.closest('tr').dataset.k);
    s.materials[k][t.dataset.f] = t.dataset.f === 'qty' ? (t.value === '' ? '' : Number(t.value) || 0) : t.value;
    await saveMats(s); refresh();
  }
  if (t.id === 'file') { for (const f of t.files) await pinFile(f); refresh(); }
  if (t.id === 'invfile' && t.files[0]) {
    const x = S.data.inventory.find(i => i.id === S.invTarget);
    await api('/api/inventory', { ...x, tags: x.tags.join(','), dataUrl: await readAsDataUrl(t.files[0]) }); refresh();
  }
});
document.addEventListener('keydown', async e => {
  if (e.target.id === 'addlink' && e.key === 'Enter' && e.target.value.trim()) {
    const url = e.target.value.trim(); e.target.value = 'Fetching preview…'; e.target.disabled = true;
    await pinUrl(url); refresh();
  }
  if (e.key === 'Escape') closePop();
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'invform') {
    e.preventDefault();
    await api('/api/inventory', Object.fromEntries(new FormData(e.target)));
    refresh();
  }
});

// ---------- drag & drop / paste ----------
const readAsDataUrl = f => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
const currentSpaceId = () => (S.view.type === 'space' ? S.view.id : '');
async function pinFile(f) {
  if (!f.type.startsWith('image/')) return toast('Only images can be dropped');
  await api('/api/item', { dataUrl: await readAsDataUrl(f), title: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), spaceId: currentSpaceId() });
  toast('Pinned');
}
async function pinUrl(url) {
  if (!/^https?:\/\//.test(url)) return toast('That does not look like a link');
  try { await api('/api/item', { url, spaceId: currentSpaceId() }); toast('Pinned'); } catch (err) { toast(err.message); }
}
let dragDepth = 0;
document.addEventListener('dragenter', e => { if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/uri-list')) { dragDepth++; document.body.classList.add('dragging'); } });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', async e => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
  const invEl = e.target.closest?.('[data-inv]');
  const files = [...e.dataTransfer.files];
  if (invEl && files[0]) { const x = S.data.inventory.find(i => i.id === invEl.dataset.inv); await api('/api/inventory', { ...x, tags: x.tags.join(','), dataUrl: await readAsDataUrl(files[0]) }); return refresh(); }
  if (files.length) { for (const f of files) await pinFile(f); return refresh(); }
  const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split('\n').find(l => /^https?:/.test(l.trim()));
  if (url) { await pinUrl(url.trim()); refresh(); }
});
document.addEventListener('paste', async e => {
  if (e.target.matches('input, textarea')) return;
  const files = [...e.clipboardData.files];
  if (files.length) { for (const f of files) await pinFile(f); return refresh(); }
  const text = e.clipboardData.getData('text').trim();
  if (/^https?:\/\//.test(text)) { await pinUrl(text); refresh(); }
});

// floating bubbles in the sky
{
  const b = $('#bubbles');
  for (let k = 0; k < 26; k++) {
    const d = document.createElement('span');
    const size = 8 + Math.random() * 46;
    d.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;animation-duration:${14 + Math.random() * 22}s;animation-delay:${-Math.random() * 30}s;--drift:${(Math.random() * 80 - 40).toFixed(0)}px`;
    b.appendChild(d);
  }
}
{
  const [type, id, tab] = location.hash.slice(1).split('/');
  if (type === 'inventory') S.view = { type };
  if (type === 'space' && id) { S.view = { type, id }; S.tab = tab || 'ideas'; S.filter = 'all'; }
}
refresh();
