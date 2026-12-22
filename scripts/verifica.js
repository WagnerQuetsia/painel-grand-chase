#!/usr/bin/env node
/* Checagem antes de publicar:  node scripts/verifica.js
   1) sintaxe dos .js  2) chaves do CSS balanceadas  3) classes do design-system.css que ninguém usa
   4) (se o Playwright estiver instalado) layout das telas sem rolagem/corte e sem erros de página. */
const fs = require('fs'), path = require('path'), cp = require('child_process'), http = require('http');
const root = path.join(__dirname, '..'); let bad = 0;
const fail = m => { console.log('✗', m); bad++; }, ok = m => console.log('✓', m);

for (const f of ['app.js', 'cloud.js']) { try { cp.execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'pipe' }); ok(f + ': sintaxe'); } catch (e) { fail(f + ': ' + String(e.stderr).split('\n')[0]); } }

for (const f of ['style.css', 'design-system.css']) {
  let d = fs.readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), depth = 0, neg = 0;
  for (const c of d) { if (c === '{') depth++; else if (c === '}') { depth--; if (depth < 0) { neg++; depth = 0; } } }
  depth === 0 && !neg ? ok(f + ': chaves balanceadas') : fail(f + ': chaves desbalanceadas (uma regra aberta engole as seguintes)');
}

const src = ['app.js', 'cloud.js', 'index.html', 'chars-data.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('');
const css = fs.readFileSync(path.join(root, 'design-system.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const dead = [...new Set([...css.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map(m => m[1]))].filter(c => !src.includes(c) && !/^s\d$/.test(c));
dead.length ? console.log('! classes sem uso no design-system.css (confira se são geradas dinamicamente):', dead.join(', ')) : ok('design-system.css: sem classes mortas');

let pw = null; try { pw = require('playwright'); } catch (e) { /* opcional */ }
if (!pw) { console.log('- layout: Playwright não encontrado, etapa ignorada'); process.exit(bad ? 1 : 0); }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const p = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); } }); });
srv.listen(0, async () => {
  const url = 'http://localhost:' + srv.address().port + '/index.html';
  const b = await pw.chromium.launch();
  for (const [w, h] of [[1920, 1080], [1536, 864], [1366, 768], [1280, 720]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } }), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    // sessão aprovada simulada: o portão de login não bloqueia o teste
    await p.addInitScript(() => { localStorage.setItem('gcpanel.cloud', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() + 36e5, user: { id: 'u1', email: 'a@b.c', name: '' } })); localStorage.setItem('gcpanel.hb', String(Date.now())); localStorage.setItem('gcpanel.linked', 'u1'); });
    await p.route('**/*.supabase.co/**', r => r.fulfill({ json: r.request().url().includes('/perfis') ? [{ status: 'aprovado', admin: false }] : [] }));
    await p.goto(url); await p.waitForTimeout(500);
    const chk = () => p.evaluate(() => [...document.querySelectorAll('.dtbl,#tbl,.cgrid,.itcard')].some(s => s.scrollHeight > s.clientHeight + 1 || s.scrollWidth > s.clientWidth + 1) || document.documentElement.scrollHeight > innerHeight + 1);
    const res = {};
    for (const r of ['missoes', 'personagens', 'itens', 'blacklist']) { await p.click(`[data-route=${r}]`); await p.waitForTimeout(300); res[r] = await chk(); }
    await p.click('[data-route=missoes]'); await p.waitForTimeout(300);
    const tabs = await p.locator('[data-scope=daily]').isVisible() ? ['daily', 'weekly'] : [null];
    for (const t of tabs) {   // alternar Semanal/Diário não pode quebrar o cabeçalho em duas linhas nem criar rolagem
      if (t) { await p.click(`[data-scope=${t}]`); await p.waitForTimeout(300); }
      if (await p.evaluate(() => document.querySelector('.head').offsetHeight > 60)) res.cabecalho = true;
      if (t && await chk()) res['missoes-' + t] = true;
    }
    const prob = Object.entries(res).filter(([k, v]) => v && !(h <= 720 && k.startsWith('missoes'))).map(([k]) => k);   // 720 px de altura: a tabela de Missões já rola um pouco (linhas no mínimo de 20 px)
    !prob.length && !errs.length ? ok(`layout ${w}×${h}`) : fail(`layout ${w}×${h}: ${prob.length ? 'rolagem/corte em ' + prob.join(', ') : ''} ${errs.join('; ')}`);
    await p.close();
  }
  // dados salvos precisam sobreviver ao recarregar (um erro na leitura devolve o painel zerado)
  {
    const p = await b.newPage();
    await p.addInitScript(() => {
      localStorage.setItem('gcpanel.cloud', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() + 36e5, user: { id: 'u1', email: 'a@b.c', name: '' } })); localStorage.setItem('gcpanel.hb', String(Date.now())); localStorage.setItem('gcpanel.linked', 'u1');
      if (!localStorage.getItem('gcpanel.v1')) localStorage.setItem('gcpanel.v1', JSON.stringify({ v: 7, items: { elesis: { arm: '5,86' } }, blacklist: [{ id: 'x', nick: 'Teste', why: 'ambos', n: 2, ts: 1 }] }));
    });
    await p.route('**/*.supabase.co/**', r => r.fulfill({ json: r.request().url().includes('/perfis') ? [{ status: 'aprovado', admin: false }] : [] }));
    await p.goto(url + '#blacklist'); await p.waitForTimeout(400); await p.reload(); await p.waitForTimeout(400);
    const rows = await p.locator('.bltab tbody tr').count(); await p.click('[data-route=itens]'); await p.waitForTimeout(300);
    const kept = await p.evaluate(() => [...document.querySelectorAll('.fin')].some(i => i.value === '5,86'));
    rows === 1 && kept ? ok('dados salvos sobrevivem ao recarregar') : fail(`dados perdidos ao recarregar (blacklist ${rows}, fragmentos ${kept})`);
    await p.close();
  }
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
});
