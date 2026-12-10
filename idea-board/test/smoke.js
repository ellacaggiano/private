// Starts the server on a spare port with a throwaway data folder and checks the main flows.
const { spawn } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path'); const assert = require('assert');
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'idea-board-'));
const PORT = 4400 + Math.floor(Math.random() * 500);
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, DATA_DIR }, stdio: 'pipe' });
const base = `http://127.0.0.1:${PORT}`;
const get = p => fetch(base + p).then(r => r.json());
const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { try { await get('/api/state'); break; } catch { await wait(100); } }
  let s = await get('/api/state');
  assert(s.items.length >= 10, 'sample ideas load');
  const nightstand = s.items.find(i => i.title.includes('Fluted'));
  assert.deepStrictEqual(nightstand.materials.slice(0, 2), ['IKEA Rast nightstand', 'half-round dowels']);
  assert(nightstand.image.startsWith('/ideas-file/'), 'local image resolved');
  assert(s.reasons.keep.includes('warm wood'), 'past reasons offered');
  await post('/api/decide', { itemId: 'note:sage-kitchen-cabinets.md', verdict: 'keep', reason: 'soft green', spaceId: 'kitchen' });
  const m1 = await post('/api/mockup', { spaceId: 'living' });
  assert(m1.itemIds.length > 0 && m1.prompt.includes('Living room'));
  assert(!m1.itemIds.includes('note:black-modern-bathroom.md'), 'tossed ideas stay out');
  await post('/api/mockup/decide', { id: m1.id, verdict: 'toss', reason: 'too busy' });
  const m2 = await post('/api/mockup', { spaceId: 'living' });
  assert.strictEqual(m2.version, 2); assert(m2.rules.less.includes('too busy'), 'mockup reason learned');
  await post('/api/inventory', { name: 'Wood stain', qty: 1, unit: 'can', tags: 'finish' });
  await post('/api/item', { dataUrl: 'data:image/png;base64,iVBORw0KGgo=', title: 'drop test', spaceId: 'living' });
  s = await get('/api/state');
  assert(s.inventory.some(x => x.name === 'Wood stain')); assert(s.items.some(i => i.title === 'drop test'));
  const html = await fetch(base + '/').then(r => r.text()); assert(html.includes('Idea Board'));
  const trav = await fetch(base + '/ideas-file/..%2F..%2Fserver.js'); assert.notStrictEqual(trav.status, 200, 'no path traversal');
  console.log('All smoke checks passed');
  srv.kill(); process.exit(0);
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });
