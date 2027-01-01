// Conferência antes de publicar: node scripts/verifica.js
const fs = require('fs'), path = require('path'), cp = require('child_process'), http = require('http');
const root = path.join(__dirname, '..');
let bad = 0;
const ok = m => console.log('✓ ' + m), fail = m => { bad++; console.log('✗ ' + m); };

for (const f of ['app.js', 'cloud.js', 'set-data.js']) { try { cp.execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'pipe' }); ok(f + ': sintaxe'); } catch (e) { fail(f + ': ' + String(e.stderr).split('\n')[0]); } }
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
css.split('{').length === css.split('}').length ? ok('style.css: chaves balanceadas') : fail('style.css: chaves desbalanceadas');

let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('! Playwright não instalado: telas não conferidas'); process.exit(bad ? 1 : 0); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(data); });
});
// sessão aprovada simulada: o portão de login não bloqueia o teste
const fake = () => {
  localStorage.setItem('gcpanel.cloud', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() + 36e5, user: { id: 'u1', email: 'a@b.c', name: '' } }));
  localStorage.setItem('gcpanel.hb', String(Date.now())); localStorage.setItem('gcpanel.linked', 'u1');
  if (!localStorage.getItem('gcpanel.v1')) localStorage.setItem('gcpanel.v1', JSON.stringify({ v: 7, items: { elesis: { arm: '5,86' } }, blacklist: [{ id: 'x', nick: 'Teste', why: 'ambos', n: 1, ts: 1 }] }));
};
srv.listen(0, async () => {
  const url = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch();
  const open = async (viewport) => {
    const p = await b.newPage({ viewport }), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(fake);
    await p.route('**/*.supabase.co/**', r => r.fulfill({ json: r.request().url().includes('/perfis') ? [{ status: 'aprovado', admin: false }] : [] }));
    await p.goto(url); await p.waitForTimeout(500);
    return { p, errs };
  };
  for (const [width, height] of [[1920, 950], [1536, 730], [1366, 650], [1280, 600]]) {
    const { p, errs } = await open({ width, height });
    const scroll = await p.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth);
    !scroll && !errs.length ? ok(`layout ${width}×${height}`) : fail(`layout ${width}×${height}: ${scroll ? 'rolagem' : ''} ${errs.join('; ')}`);
    await p.close();
  }
  const { p, errs } = await open({ width: 1366, height: 650 });
  await p.keyboard.press('1'); await p.keyboard.press('.'); await p.keyboard.press('/'); await p.reload(); await p.waitForTimeout(500);
  const d = await p.evaluate(() => JSON.parse(localStorage.getItem('gcpanel.v1')));
  d.done.weekly.map.vr.includes('elesis') && d.blacklist.length === 1 && d.items.elesis.arm === '5,86' && !errs.length ? ok('marcações e dados antigos sobrevivem ao recarregar') : fail('dados perdidos ao recarregar ' + errs.join('; '));
  await p.goto(url + 'v2/'); await p.waitForTimeout(800);
  p.url() === url ? ok('endereço antigo /v2/ redireciona') : fail('/v2/ não redireciona: ' + p.url());
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
});
