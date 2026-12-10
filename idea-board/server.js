#!/usr/bin/env node
// Idea Board: a small local web app for rooms, DIY projects, saved ideas,
// keep/toss reasons, learning mockups and a materials inventory.
// No dependencies. Run: node server.js   (Node 18+)

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 4321);
const IDEAS_DIR = path.resolve(process.env.IDEAS_DIR || path.join(ROOT, 'sample-data', '40-saved-ideas'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const DB_FILE = path.join(DATA_DIR, 'board.json');
const UPLOADS = path.join(DATA_DIR, 'uploads');
const SEED_FILE = path.join(ROOT, 'sample-data', 'board.sample.json');

fs.mkdirSync(UPLOADS, { recursive: true });

// ---------- storage ----------
function loadDb() {
  if (!fs.existsSync(DB_FILE)) {
    const seed = fs.existsSync(SEED_FILE)
      ? JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'))
      : {};
    saveDb(normalize(seed));
  }
  return normalize(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
}
function normalize(db) {
  return {
    spaces: db.spaces || [],        // { id, kind: 'room'|'project', name, notes, materials:[{name, qty}] }
    items: db.items || [],          // manually added pins: { id, title, image, url, note, tags, spaceId, createdAt }
    decisions: db.decisions || {},  // itemId -> { verdict:'keep'|'toss', reason, spaceId, at }
    mockups: db.mockups || [],      // { id, spaceId, version, itemIds, palette, rules, prompt, verdict, reason, at }
    inventory: db.inventory || [],  // { id, name, qty, unit, location, tags, image, note }
    assignments: db.assignments || {}, // itemId -> [spaceId]  (put any idea into rooms/projects)
  };
}
function saveDb(db) {
  fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db, null, 2));
  fs.renameSync(DB_FILE + '.tmp', DB_FILE);
}
const id = () => crypto.randomBytes(6).toString('hex');

// ---------- reading the ideas folder ----------
// Each idea is a Markdown note. YAML-ish front matter is optional; anything
// we can find (title, url/source, image, tags, room/project, materials) is used.
function parseFrontMatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  let lastKey = null;
  for (const line of m[1].split(/\r?\n/)) {
    const list = line.match(/^\s*-\s+(.*)$/);
    if (list && lastKey) {
      if (!Array.isArray(meta[lastKey])) meta[lastKey] = meta[lastKey] ? [meta[lastKey]] : [];
      meta[lastKey].push(unquote(list[1]));
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_\- ]+):\s*(.*)$/);
    if (kv) {
      lastKey = kv[1].trim().toLowerCase();
      let v = kv[2].trim();
      if (v.startsWith('[') && v.endsWith(']')) v = v.slice(1, -1).split(',').map(s => unquote(s.trim())).filter(Boolean);
      else v = unquote(v);
      meta[lastKey] = v;
    }
  }
  return { meta, body: text.slice(m[0].length) };
}
const unquote = s => s.replace(/^["']|["']$/g, '');
const asList = v => (Array.isArray(v) ? v : v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : []);

function readIdeas() {
  if (!fs.existsSync(IDEAS_DIR)) return [];
  const out = [];
  const walk = dir => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.')) continue;
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (/\.md$/i.test(ent.name)) {
        try { out.push(ideaFromNote(p)); } catch (e) { /* skip unreadable notes */ }
      }
    }
  };
  walk(IDEAS_DIR);
  return out;
}

function ideaFromNote(file) {
  const text = fs.readFileSync(file, 'utf8');
  const { meta, body } = parseFrontMatter(text);
  const rel = path.relative(IDEAS_DIR, file);
  const heading = (body.match(/^#\s+(.+)$/m) || [])[1];
  const mdImage = (body.match(/!\[[^\]]*\]\(([^)\s]+)/) || [])[1];
  const wikiImage = (body.match(/!\[\[([^\]|]+\.(?:png|jpe?g|gif|webp|svg))/i) || [])[1];
  const firstUrl = (body.match(/https?:\/\/[^\s)>\]]+/) || [])[0];
  let image = meta.image || meta.cover || meta.thumbnail || mdImage || wikiImage || '';
  if (image && !/^https?:|^data:/.test(image)) {
    // local image next to the note (or anywhere in the ideas folder)
    const local = path.resolve(path.dirname(file), image);
    image = fs.existsSync(local)
      ? '/ideas-file/' + encodeURIComponent(path.relative(IDEAS_DIR, local))
      : '';
  }
  const summary = body
    .replace(/^#.*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)|!\[\[[^\]]*\]\]/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(saved from\s*)?https?:\/\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);
  return {
    id: 'note:' + rel,
    source: 'ideas-folder',
    file: rel,
    title: meta.title || heading || path.basename(file, '.md'),
    url: meta.url || meta.source || meta.link || firstUrl || '',
    image,
    type: meta.type || meta.kind || meta.category || '',
    tags: asList(meta.tags),
    space: meta.room || meta.project || meta.space || '',
    materials: asList(meta.materials),
    alternatives: asList(meta.alternatives || meta['alternative materials'] || meta.swaps),
    summary,
    createdAt: meta.date || meta.created || fs.statSync(file).mtime.toISOString(),
  };
}

// ---------- learning from reasons ----------
// Every keep/toss reason becomes a signal. Words and tags from kept items
// gain weight; tossed ones lose it. Mockups rank items by those weights and
// carry the reasons forward as design rules, so each new version leans further
// toward what was kept and away from what was tossed.
const STOP = new Set('a an the and or of to in on for with is it this that too not no very so my me i just kind more less than but be are was its at as by from'.split(' '));
const words = s => String(s || '').toLowerCase().split(/[^a-z0-9']+/).filter(w => w.length > 2 && !STOP.has(w));
function itemTokens(it) {
  return [...words(it.title), ...words(it.summary).slice(0, 30), ...(it.tags || []).map(t => 'tag:' + t.toLowerCase()), ...(it.type ? ['type:' + it.type.toLowerCase()] : [])];
}
function learnWeights(db, all, spaceId) {
  const w = {};
  const add = (k, v) => (w[k] = (w[k] || 0) + v);
  const byId = Object.fromEntries(all.map(i => [i.id, i]));
  for (const [itemId, d] of Object.entries(db.decisions)) {
    const it = byId[itemId];
    if (!it) continue;
    const scope = !spaceId || d.spaceId === spaceId ? 1 : 0.35; // other spaces still teach a little
    const sign = d.verdict === 'keep' ? 1 : -1;
    for (const t of new Set(itemTokens(it))) add(t, sign * scope);
    for (const t of words(d.reason)) add('why:' + t, sign * scope);
  }
  for (const m of db.mockups) {
    if (!m.verdict) continue;
    const sign = m.verdict === 'keep' ? 1 : -1;
    for (const iid of m.itemIds) {
      const it = byId[iid];
      if (it) for (const t of new Set(itemTokens(it))) add(t, 0.5 * sign);
    }
    for (const t of words(m.reason)) add('why:' + t, sign);
  }
  return w;
}
function scoreItem(it, w) {
  let s = 0;
  for (const t of itemTokens(it)) s += w[t] || 0;
  for (const t of words(it.title + ' ' + it.summary)) s += 0.5 * (w['why:' + t] || 0);
  return s;
}

const PALETTES = {
  warm: ['#c8a27a', '#e9dccb', '#8a5a3b', '#f6f1ea', '#3d2b1f'],
  wood: ['#a47148', '#d9c3a5', '#5b3a29', '#efe6d8', '#2f2a26'],
  green: ['#7d8f69', '#dfe3d3', '#4a5a3c', '#f4f1e8', '#283023'],
  sage: ['#9caf88', '#e6ebdd', '#5e6e4f', '#faf8f2', '#2f3529'],
  white: ['#f5f2ec', '#e2ddd3', '#bdb4a6', '#ffffff', '#3a3835'],
  black: ['#1f1f1f', '#d8d2c8', '#6b6259', '#f2efe9', '#a38b6d'],
  blue: ['#5d7a96', '#dbe4ec', '#2e4a63', '#f5f7f9', '#c9a46b'],
  pink: ['#d8a7a0', '#f3e1dc', '#9c5d57', '#fbf6f3', '#3b2a28'],
  terracotta: ['#c56a4a', '#ecd3c3', '#7f3b25', '#f8efe8', '#2e2420'],
  boho: ['#c08b5c', '#e8d9c4', '#7c6a4f', '#f7f0e4', '#40342a'],
  modern: ['#2b2b2b', '#e5e5e5', '#8c8c8c', '#fafafa', '#c0a062'],
  cozy: ['#b07d62', '#ead8c6', '#6e4a3a', '#f8f1e9', '#33261e'],
};
function pickPalette(w) {
  let best = 'warm', bestScore = -Infinity;
  for (const name of Object.keys(PALETTES)) {
    const s = (w[name] || 0) + (w['tag:' + name] || 0) + (w['why:' + name] || 0);
    if (s > bestScore) { best = name; bestScore = s; }
  }
  return { name: best, colors: PALETTES[best] };
}

function buildMockup(db, all, spaceId) {
  const space = db.spaces.find(s => s.id === spaceId);
  const w = learnWeights(db, all, spaceId);
  const kept = all.filter(i => db.decisions[i.id]?.verdict === 'keep');
  const tossed = new Set(Object.entries(db.decisions).filter(([, d]) => d.verdict === 'toss').map(([k]) => k));
  const inSpace = i => (db.decisions[i.id]?.spaceId === spaceId) || i.spaceId === spaceId || (db.assignments[i.id] || []).includes(spaceId) || (space && i.space && i.space.toLowerCase() === space.name.toLowerCase());
  const pool = all.filter(i => !tossed.has(i.id) && i.image);
  const ranked = pool
    .map(i => ({ i, s: scoreItem(i, w) + (inSpace(i) ? 3 : 0) + (db.decisions[i.id]?.verdict === 'keep' ? 2 : 0) }))
    .sort((a, b) => b.s - a.s);
  const chosen = ranked.slice(0, 6).map(r => r.i);

  const reasonsFor = verdict => Object.entries(db.decisions)
    .filter(([, d]) => d.verdict === verdict && d.reason && (!spaceId || d.spaceId === spaceId))
    .map(([, d]) => d.reason)
    .concat(db.mockups.filter(m => m.spaceId === spaceId && m.verdict === verdict && m.reason).map(m => m.reason));
  const count = arr => Object.entries(arr.reduce((a, r) => ((a[r.toLowerCase()] = (a[r.toLowerCase()] || 0) + 1), a), {}))
    .sort((a, b) => b[1] - a[1]).map(([r]) => r);
  const more = count(reasonsFor('keep')).slice(0, 6);
  const less = count(reasonsFor('toss')).slice(0, 6);
  const palette = pickPalette(w);
  const topTags = Object.entries(w).filter(([k, v]) => k.startsWith('tag:') && v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k.slice(4));
  const version = db.mockups.filter(m => m.spaceId === spaceId).length + 1;
  const name = space ? space.name : 'this space';
  const kind = space?.kind === 'project' ? 'DIY project' : 'room';
  const prompt = [
    `Photorealistic ${kind === 'room' ? 'interior design mockup' : 'finished DIY project photo'} of ${name}.`,
    topTags.length ? `Style: ${topTags.join(', ')}.` : '',
    `Palette: ${palette.name} tones (${palette.colors.join(', ')}).`,
    more.length ? `Lean into: ${more.join('; ')}.` : '',
    less.length ? `Avoid: ${less.join('; ')}.` : '',
    chosen.length ? `Reference ideas: ${chosen.map(c => c.title).join('; ')}.` : '',
    space?.notes ? `Notes: ${space.notes}` : '',
  ].filter(Boolean).join(' ');
  return {
    id: id(), spaceId, version, itemIds: chosen.map(c => c.id), palette, rules: { more, less, tags: topTags },
    prompt, verdict: null, reason: '', at: new Date().toISOString(), basedOn: { keeps: kept.length, decisions: Object.keys(db.decisions).length },
  };
}

// ---------- link previews ----------
async function preview(url) {
  if (/\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(url)) return { url, image: url, title: path.basename(new URL(url).pathname) };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': 'Mozilla/5.0 (IdeaBoard link preview)' } });
    clearTimeout(t);
    const html = (await res.text()).slice(0, 400000);
    const meta = p => (html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']+)`, 'i')) ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${p}["']`, 'i')) || [])[1];
    const title = meta('og:title') || (html.match(/<title[^>]*>([^<]+)/i) || [])[1] || url;
    let image = meta('og:image') || meta('twitter:image') || '';
    if (image) image = new URL(image, url).href;
    return { url, title: decodeEntities(title.trim()), image, note: decodeEntities(meta('og:description') || '') };
  } catch {
    return { url, title: url, image: '' };
  }
}
const decodeEntities = s => s.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// ---------- http ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif' };
function sendFile(res, file) {
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
}
function safeJoin(base, rel) {
  const p = path.resolve(base, rel);
  return p === base || p.startsWith(base + path.sep) ? p : null;
}
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
function readBody(req, limit = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch (e) { reject(e); } });
  });
}

function allItems(db) {
  const notes = readIdeas();
  return [...db.items.map(i => ({ source: 'pin', tags: [], materials: [], alternatives: [], summary: i.note || '', ...i })), ...notes];
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(u.pathname);
  try {
    if (req.method === 'GET' && p === '/api/state') {
      const db = loadDb();
      const items = allItems(db);
      const reasons = { keep: {}, toss: {} };
      for (const d of Object.values(db.decisions)) if (d.reason) reasons[d.verdict][d.reason] = (reasons[d.verdict][d.reason] || 0) + 1;
      for (const m of db.mockups) if (m.verdict && m.reason) reasons[m.verdict][m.reason] = (reasons[m.verdict][m.reason] || 0) + 1;
      const sortR = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([r]) => r).slice(0, 12);
      return json(res, 200, { ...db, items, reasons: { keep: sortR(reasons.keep), toss: sortR(reasons.toss) }, ideasDir: IDEAS_DIR });
    }
    if (req.method === 'POST' && p.startsWith('/api/')) {
      const body = await readBody(req);
      const db = loadDb();
      switch (p) {
        case '/api/space': {
          if (body.id) Object.assign(db.spaces.find(s => s.id === body.id) || {}, body);
          else db.spaces.push({ id: id(), kind: body.kind === 'project' ? 'project' : 'room', name: body.name || 'Untitled', notes: body.notes || '', materials: [] });
          break;
        }
        case '/api/assign': {
          const cur = new Set(db.assignments[body.itemId] || []);
          body.on ? cur.add(body.spaceId) : cur.delete(body.spaceId);
          db.assignments[body.itemId] = [...cur];
          break;
        }
        case '/api/space/delete': db.spaces = db.spaces.filter(s => s.id !== body.id); break;
        case '/api/item': {
          let img = body.image || '';
          if (body.dataUrl) {
            const m = body.dataUrl.match(/^data:image\/([a-z+]+);base64,(.+)$/);
            if (!m) return json(res, 400, { error: 'not an image' });
            const ext = m[1] === 'jpeg' ? 'jpg' : m[1].replace('svg+xml', 'svg');
            const name = id() + '.' + ext;
            fs.writeFileSync(path.join(UPLOADS, name), Buffer.from(m[2], 'base64'));
            img = '/uploads/' + name;
          }
          let extra = {};
          if (body.url && !img) extra = await preview(body.url);
          db.items.unshift({ id: id(), title: body.title || extra.title || 'Untitled', image: img || extra.image || '', url: body.url || '', note: body.note || extra.note || '', tags: asList(body.tags), spaceId: body.spaceId || '', createdAt: new Date().toISOString() });
          break;
        }
        case '/api/item/delete': db.items = db.items.filter(i => i.id !== body.id); delete db.decisions[body.id]; break;
        case '/api/decide': {
          if (!body.verdict) delete db.decisions[body.itemId];
          else db.decisions[body.itemId] = { verdict: body.verdict, reason: String(body.reason || '').trim().slice(0, 60), spaceId: body.spaceId || '', at: new Date().toISOString() };
          break;
        }
        case '/api/mockup': {
          const m = buildMockup(db, allItems(db), body.spaceId || '');
          db.mockups.push(m);
          saveDb(db);
          return json(res, 200, m);
        }
        case '/api/mockup/decide': {
          const m = db.mockups.find(x => x.id === body.id);
          if (m) { m.verdict = body.verdict; m.reason = String(body.reason || '').trim().slice(0, 60); }
          break;
        }
        case '/api/inventory': {
          const fields = { name: body.name || 'Untitled', qty: body.qty === '' || body.qty == null ? '' : Number(body.qty), unit: body.unit || '', location: body.location || '', tags: asList(body.tags), note: body.note || '' };
          if (body.dataUrl) {
            const m = body.dataUrl.match(/^data:image\/([a-z+]+);base64,(.+)$/);
            if (m) { const name = id() + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]); fs.writeFileSync(path.join(UPLOADS, name), Buffer.from(m[2], 'base64')); fields.image = '/uploads/' + name; }
          }
          const ex = body.id && db.inventory.find(x => x.id === body.id);
          if (ex) Object.assign(ex, fields); else db.inventory.push({ id: id(), image: '', ...fields });
          break;
        }
        case '/api/inventory/delete': db.inventory = db.inventory.filter(x => x.id !== body.id); break;
        case '/api/space/materials': {
          const s = db.spaces.find(x => x.id === body.spaceId);
          if (s) s.materials = (body.materials || []).map(m => ({ name: String(m.name || '').trim(), qty: m.qty === '' || m.qty == null ? '' : Number(m.qty) })).filter(m => m.name);
          break;
        }
        default: return json(res, 404, { error: 'unknown endpoint' });
      }
      saveDb(db);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && p.startsWith('/uploads/')) {
      const f = safeJoin(UPLOADS, p.slice(9));
      return f ? sendFile(res, f) : json(res, 400, {});
    }
    if (req.method === 'GET' && p.startsWith('/ideas-file/')) {
      const f = safeJoin(IDEAS_DIR, p.slice(12));
      return f ? sendFile(res, f) : json(res, 400, {});
    }
    if (req.method === 'GET') {
      const f = safeJoin(path.join(ROOT, 'public'), p === '/' ? 'index.html' : p.slice(1));
      return f ? sendFile(res, f) : json(res, 400, {});
    }
    json(res, 405, {});
  } catch (e) {
    json(res, 500, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Idea Board running at http://localhost:${PORT}`);
  console.log(`Reading ideas from: ${IDEAS_DIR}`);
  console.log(`Saving your board to: ${DB_FILE}`);
});
