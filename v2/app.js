/* Painel Grand Chase, versão 2: tela de seleção de personagem, feita para teclado.
   Usa os MESMOS dados do painel clássico (localStorage gcpanel.v1 + cloud.js) e só altera
   marcações, rotação e blacklist; todo o resto é preservado como está. */
(function () {
  'use strict';
  const KEY = 'gcpanel.v1', DAY = 864e5, VR_REF = '2027-01-01T12:00:00Z';   // semana em que o Vazio rotativo era V3
  const CHARS = [['elesis', 'Elesis'], ['lire', 'Lire'], ['arme', 'Arme'], ['las', 'Lass'], ['ryan', 'Ryan'], ['ronan', 'Ronan'], ['amy', 'Amy'], ['jin', 'Jin'], ['sieg', 'Sieghart'], ['mari', 'Mari'],
    ['dio', 'Dio'], ['zero', 'Zero'], ['ley', 'Rey'], ['lupus', 'Lupus'], ['rin', 'Lin'], ['asin', 'Azin'], ['lime', 'Holy'], ['edel', 'Edel'], ['beigas', 'Veigas'], ['uno', 'Uno'],
    ['decanee', 'Decane'], ['ai', 'Ai'], ['kallia', 'Kallia'], ['iris', 'Iris'], ['ereb', 'Ereb']];
  const NAME = Object.fromEntries(CHARS);
  const TASKS = () => ({
    weekly: [{ id: 'vr', name: 'V rot.', grp: 'vazio', rotOpts: ['V1', 'V2', 'V3'], rotSel: 'V1' }, { id: 'v4', name: 'V4', grp: 'vazio' }, { id: 'w3', name: 'CA' }, { id: 'w4', name: 'Torre' }],
    daily: [{ id: 'd1', name: 'Claustro' }, { id: 'd2', name: 'Extinção' }, { id: 'd3', name: 'Fornalha' }, { id: 'd4', name: 'Altar' }, { id: 'd5', name: 'Berkas' }],
  });
  const WHY = { ausente: 'Ausente', ajuda: 'Não ajuda', ambos: 'Ausente e não ajuda' };
  const SCN = { weekly: 'Semanais', daily: 'Diárias' };
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  // ---------- dados ----------
  let D = read(), view = 'play', tab = 'missions', cur = null, query = '', why = 'ausente';
  function read() {
    let d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* começa vazio */ }
    return d && typeof d === 'object' ? d : { v: 7 };
  }
  function save(silent) {
    try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { /* segue em memória */ }
    if (!silent && window.Cloud) window.Cloud.touch();
  }
  function periodStart(sc, now = new Date()) {
    const r = { hour: 0, minute: 0, weekDay: 1, tz: 'local', ...D.reset };
    const off = r.tz === 'local' ? -now.getTimezoneOffset() : +r.tz, w = new Date(now.getTime() + off * 60000);
    let t = Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate(), r.hour, r.minute);
    if (sc === 'daily') { if (t > w.getTime()) t -= DAY; }
    else { t -= ((w.getUTCDay() - r.weekDay + 7) % 7) * DAY; if (t > w.getTime()) t -= 7 * DAY; }
    return t - off * 60000;
  }
  const nextReset = sc => periodStart(sc, new Date(periodStart(sc) + (sc === 'daily' ? 1.5 : 7.5) * DAY));
  // zera o que venceu e avança a coluna rotativa (mesma regra do painel clássico)
  function refresh() {
    let changed = false;
    D.tasks = D.tasks || TASKS(); D.done = D.done || {};
    for (const sc of ['weekly', 'daily']) {
      const key = periodStart(sc);
      if (!D.done[sc] || D.done[sc].key !== key) { D.done[sc] = { key, map: {} }; changed = true; }
    }
    const week = periodStart('weekly');
    for (const sc of ['weekly', 'daily']) for (const t of D.tasks[sc] || []) {
      if (!t.rotOpts) continue;
      if (!t.rotAt) {
        if (t.id === 'vr' && t.rotOpts.includes('V3')) { t.rotSel = 'V3'; t.rotAt = periodStart('weekly', new Date(VR_REF)); }
        else t.rotAt = week;
        changed = true;
      }
      const n = Math.round((week - t.rotAt) / (7 * DAY));
      if (n > 0) { t.rotSel = t.rotOpts[(Math.max(0, t.rotOpts.indexOf(t.rotSel)) + n) % t.rotOpts.length]; t.rotAt = week; changed = true; }
    }
    if (changed) save(true);
    return changed;
  }
  const missions = () => ['weekly', 'daily'].flatMap(sc => (D.tasks[sc] || []).filter(t => t.active !== false && !(D.hidden || {})[t.id]).map(t => ({ sc, id: t.id, name: t.rotSel || t.name })));
  const roster = () => {
    const order = (D.order || []).filter(id => NAME[id]);
    return order.concat(CHARS.map(c => c[0]).filter(id => !order.includes(id))).filter(id => (D.chars || {})[id]?.on !== false);
  };
  const isDone = (m, id) => (D.done[m.sc].map[m.id] || []).includes(id);
  const pending = (id, ms = missions()) => ms.filter(m => !isDone(m, id)).length;

  // ---------- marcar e desfazer ----------
  const undo = [];
  function apply(pairs, value, label) {   // pairs: [[missão, personagem]]
    const changed = pairs.filter(([m, id]) => isDone(m, id) !== value);
    if (!changed.length) return;
    const put = (v) => { for (const [m, id] of changed) { const s = new Set(D.done[m.sc].map[m.id] || []); v ? s.add(id) : s.delete(id); D.done[m.sc].map[m.id] = [...s]; } };
    const at = cur, keys = [D.done.weekly.key, D.done.daily.key];
    put(value);
    undo.push(() => { if (D.done.weekly.key !== keys[0] || D.done.daily.key !== keys[1]) return toast('O período já virou.'); put(!value); cur = at; save(); render(); toast('Desfeito'); });
    if (undo.length > 50) undo.shift();
    save(); toast(label, true);
  }
  let advanceT = 0;
  function toggle(i) {
    const m = missions()[i]; if (!m || !cur) return;
    const v = !isDone(m, cur);
    apply([[m, cur]], v, `${NAME[cur]}: ${m.name} ${v ? 'feita' : 'desmarcada'}`);
    render(); flash(m);
    if (v && !pending(cur)) advanceSoon();
  }
  function finish() {
    if (!cur) return;
    const ms = missions().filter(m => !isDone(m, cur));
    if (!ms.length) return next(1);
    apply(ms.map(m => [m, cur]), true, `${NAME[cur]}: tudo feito`); render(); advanceSoon();
  }
  function advanceSoon() { clearTimeout(advanceT); const was = cur; advanceT = setTimeout(() => { if (cur === was && !pending(was)) next(1); }, 550); }
  function move(step) {   // anterior / seguinte na ordem, com ou sem pendência
    const r = roster(); if (!r.length) return; cur = r[(r.indexOf(cur) + step + r.length) % r.length]; render();
  }
  function next(step) {   // próximo personagem com algo pendente
    const r = roster(), ms = missions(), from = r.indexOf(cur);
    for (let k = 1; k <= r.length; k++) { const id = r[(from + k * step + r.length * k) % r.length]; if (pending(id, ms)) { cur = id; return render(); } }
    render();
  }

  // ---------- telas ----------
  const face = id => (window.PORTRAITS || {})[id] ? `<img src="${window.PORTRAITS[id]}" alt="">` : `<span class="ph">${esc(NAME[id][0])}</span>`;
  const color = id => (window.CHAR_INFO || {})[id]?.bg || '#8fa2e8';
  const cls = id => { const l = (window.CHAR_INFO || {})[id]?.classes || []; return l[(D.chars || {})[id]?.cls ?? l.length - 1] || ''; };
  const notches = (id, ms) => `<span class="notches">${ms.map(m => `<i class="${m.sc}${isDone(m, id) ? ' on' : ''}"></i>`).join('')}</span>`;
  const left = ms => { const h = Math.floor(ms / 36e5); return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h` : `${Math.max(1, Math.floor(ms / 6e4))}min`; };

  // atributos do set: totais e cada item (somente leitura; a edição é no painel clássico)
  function setHTML(id) {
    const { DEFSLOTS, fixOf } = window.GCSET, st = (D.chars || {})[id] || {}, hid = st.hideAttr || {}, gear = st.gear || {};
    const slots = DEFSLOTS().map(s => ({ ...s, ...(D.slots || []).find(x => x.id === s.id) }));
    const fmt = (v, p) => p ? v.toFixed(2).replace('.', ',') + '%' : Math.round(v).toLocaleString('pt-BR');
    const sum = {}, items = [], none = [];
    for (const sl of slots) {
      const g = gear[sl.id] || {}, fxo = fixOf(sl, g.n), rows = [];
      if (!(fxo && fxo.only)) for (const r of sl.rec || []) if ((g.v || {})[r.k]) rows.push({ k: r.k, v: +g.v[r.k], p: r.p });
      if (fxo) rows.push(...fxo.list);
      for (const r of rows) { sum[r.k] = sum[r.k] || { v: 0, p: r.p }; sum[r.k].v += r.v; }
      if (rows.length || g.n) items.push(`<h4>${esc(sl.name)}<small>${esc(g.n || '')}</small></h4>${attrs(rows.filter(r => !hid[r.k]))}`); else none.push(sl.name);
    }
    function attrs(rows) { return `<dl>${rows.map(r => `<dt>${esc(r.k)}</dt><dd>${fmt(r.v, r.p)}</dd>`).join('')}</dl>`; }
    const total = Object.entries(sum).filter(([k]) => !hid[k]).map(([k, x]) => ({ k, v: x.v, p: x.p }));
    return `<div class="set">${total.length ? `<h3>Totais</h3>${attrs(total)}<h3>Itens</h3>${items.join('')}` : '<p class="nobody">Nenhum atributo cadastrado para este personagem.</p>'}
      ${none.length && total.length ? `<p class="none">Vazio: ${none.map(esc).join(', ')}</p>` : ''}<a href="../">Editar no painel clássico</a></div>`;
  }
  function focusHTML(mini) {
    const ms = missions(), id = cur;
    if (!id) return `<p class="nobody">Nenhum personagem ativo. Ative no painel clássico, em Personagens.</p>`;
    const n = pending(id, ms);
    const keys = sc => ms.map((m, i) => m.sc !== sc ? '' : `<button class="key ${sc}" data-m="${i}" aria-pressed="${isDone(m, id)}">${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}<span>${esc(m.name)}</span></button>`).join('');
    const head = `<div class="who" style="--c:${color(id)}">${mini ? '<button class="step" data-step="-1" aria-label="Personagem anterior">&lt;</button>' : ''}${face(id)}<div class="info"><h2>${esc(NAME[id])}</h2><p>${mini ? '' : esc(cls(id)) + '<br>'}<b class="${n ? '' : 'ok'}">${n ? (n === 1 ? 'falta 1' : `faltam ${n}`) : 'tudo feito'}</b></p></div>${mini ? '<button class="step" data-step="1" aria-label="Próximo personagem">&gt;</button>' : ''}</div>`;
    const tabs = mini ? '' : `<div class="tabs" role="group" aria-label="O que mostrar"><button data-tab="missions" aria-pressed="${tab === 'missions'}">Missões</button><button data-tab="set" aria-pressed="${tab === 'set'}">Set <kbd>.</kbd></button></div>`;
    if (!mini && tab === 'set') return head + tabs + setHTML(id);
    return head + tabs + `${['weekly', 'daily'].map(sc => ms.some(m => m.sc === sc) ? `<h3>${SCN[sc]}<small>zera em ${left(nextReset(sc) - Date.now())}</small></h3><div class="keys">${keys(sc)}</div>` : '').join('')}
      <div class="acts">${n ? '<button data-finish><kbd>0</kbd> Marcar tudo</button>' : ''}<button data-next><kbd>Enter</kbd> Próximo pendente</button>${undo.length ? '<button data-undo><kbd>⌫</kbd> Desfazer</button>' : ''}</div>`;
  }
  function playHTML() {
    const ms = missions(), r = roster();
    return `<div class="play"><div class="roster" role="listbox" aria-label="Personagens">${r.map(id => {
      const n = pending(id, ms);
      return `<button class="tile${id === cur ? ' cur' : ''}${n ? '' : ' full'}" role="option" aria-selected="${id === cur}" data-c="${id}" style="--c:${color(id)}">
        <span class="pic">${face(id)}</span><span class="nm">${esc(NAME[id])}</span>${notches(id, ms)}</button>`;
    }).join('')}</div><section class="focus">${focusHTML()}</section></div>`;
  }
  function boardHTML() {
    const ms = missions(), r = roster();
    return `<div class="board" style="--rows:${r.length}"><table><thead><tr><th scope="col">Personagem</th>${ms.map((m, i) => `<th scope="col" class="${m.sc}"><button data-col="${i}" title="Marcar ou desmarcar todos em ${esc(m.name)}">${esc(m.name)}<small>${r.filter(id => isDone(m, id)).length}/${r.length}</small></button></th>`).join('')}</tr></thead>
      <tbody>${r.map(id => `<tr class="${pending(id, ms) ? '' : 'full'}"><th scope="row"><button data-open="${id}">${face(id)}<span>${esc(NAME[id])}</span></button></th>${ms.map((m, i) => `<td><button class="dot ${m.sc}" data-cell="${id}:${i}" aria-pressed="${isDone(m, id)}" aria-label="${esc(NAME[id] + ', ' + m.name)}"></button></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function matches() {
    const q = norm(query), all = D.blacklist || [];
    return q ? all.filter(e => norm(e.nick).includes(q)) : all;
  }
  function listResults() {
    const q = norm(query), found = matches(), exact = (D.blacklist || []).find(e => norm(e.nick) === q);
    const verdict = !q ? '' : exact
      ? `<p class="verdict bad"><b>${esc(exact.nick)}</b> está na blacklist: ${esc(WHY[exact.why] || 'Ausente').toLowerCase()}.</p>`
      : `<p class="verdict ${found.length ? 'near' : 'good'}">${found.length ? `Nenhum nick igual a <b>${esc(query.trim())}</b>, mas há parecidos abaixo.` : `<b>${esc(query.trim())}</b> não está na blacklist.`}<span><kbd>Enter</kbd> adicionar</span></p>`;
    return verdict + (found.length ? `<ul>${found.map(e => `<li><b>${esc(e.nick)}</b><span>${esc(WHY[e.why] || 'Ausente')}</span><span class="note">${esc(e.note || '')}</span><button data-del="${esc(e.id)}" title="Tirar da lista">Remover</button></li>`).join('')}</ul>`
      : q ? '' : '<p class="nobody">Ninguém na lista. Digite um nick acima para adicionar o primeiro.</p>');
  }
  const listHTML = () => `<div class="black"><input id="nick" type="search" maxlength="32" autocomplete="off" spellcheck="false" placeholder="Digite o nick para conferir" aria-label="Nick do jogador" value="${esc(query)}">
    <div class="whys" role="group" aria-label="Motivo ao adicionar">${Object.entries(WHY).map(([k, v]) => `<button data-why="${k}" aria-pressed="${why === k}">${v}</button>`).join('')}</div><div id="results">${listResults()}</div></div>`;

  function render() {
    const r = roster(), ms = missions();
    if (!r.includes(cur)) cur = r.find(id => pending(id, ms)) || r[0] || null;
    const keep = view === 'list' && document.activeElement?.id === 'nick';
    const scroll = $('.board')?.scrollTop;
    $('#view').innerHTML = view === 'board' ? boardHTML() : view === 'list' ? listHTML() : playHTML();
    if (scroll) { const b = $('.board'); if (b) b.scrollTop = scroll; }
    if (keep) { const i = $('#nick'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-current', String(b.dataset.view === view));
    summary(r, ms); renderMini();
  }
  // o que falta aparece no topo, no título da aba e no ícone (visível no alt+tab)
  function summary(r, ms) {
    const count = sc => r.reduce((a, id) => a + pending(id, ms.filter(m => m.sc === sc)), 0), w = count('weekly'), d = count('daily');
    $('#score').innerHTML = `<span class="weekly">Semanais <b>${w || '✓'}</b></span><span class="daily">Diárias <b>${d || '✓'}</b></span>`;
    document.title = w + d ? `(${w + d}) Grand Chase` : 'Tudo feito · Grand Chase';
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = w + d ? '#dcb465' : '#94bd7c'; g.beginPath(); g.roundRect(0, 0, 64, 64, 14); g.fill();
    g.fillStyle = '#26282c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 38px sans-serif'; g.fillText(w + d > 99 ? '99' : w + d || '✓', 32, 35);
    $('#fav').href = c.toDataURL();
  }
  function flash(m) { const i = missions().findIndex(x => x.id === m.id); for (const doc of [document, mini?.document]) doc?.querySelector(`.key[data-m="${i}"]`)?.classList.add('hit'); }
  let toastT = 0;
  function toast(text, withUndo) {
    const t = $('#toast'); t.hidden = false; t.innerHTML = esc(text) + (withUndo ? ' <button data-undo>Desfazer</button>' : '');
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500);
  }

  // ---------- mini janela (por cima do jogo) ----------
  let mini = null;
  function renderMini() { if (mini) mini.document.body.innerHTML = `<div class="focus mini">${focusHTML(true)}</div>`; }
  async function openMini() {
    if (mini) return mini.close();
    if (!window.documentPictureInPicture) return toast('A mini janela precisa do Chrome ou do Edge no computador.');
    try { mini = await window.documentPictureInPicture.requestWindow({ width: 300, height: 480 }); }
    catch (e) { return toast('O navegador não abriu a mini janela.'); }
    // o estilo vai copiado para dentro da janelinha (com o endereço completo das fontes)
    const css = mini.document.createElement('style'), base = new URL('fonts/', location.href).href;
    css.textContent = [...document.styleSheets].flatMap(sh => [...sh.cssRules].map(r => r.cssText)).join('\n').replace(/url\("?fonts\//g, m => m.replace('fonts/', base));
    mini.document.head.appendChild(css);
    mini.document.documentElement.lang = 'pt-BR'; mini.document.body.className = 'pip';
    mini.document.addEventListener('click', onClick); mini.document.addEventListener('keydown', onKey);
    mini.addEventListener('pagehide', () => { mini = null; });
    renderMini();
  }

  // ---------- eventos ----------
  const locked = () => document.body.classList.contains('gated') || !!document.querySelector('.modal-bg.open');
  function onClick(e) {
    const b = e.target.closest('button'); if (!b || locked() || b.closest('.modal-bg, #gate, #acct')) return;
    const d = b.dataset;
    if (d.view) { view = d.view; query = ''; render(); if (view === 'list') $('#nick').focus(); }
    else if (b.id === 'pip') openMini();
    else if (d.c) { cur = d.c; render(); }
    else if (d.open) { cur = d.open; view = 'play'; render(); }
    else if (d.step) move(+d.step);
    else if (d.tab) { tab = d.tab; render(); }
    else if (d.m != null) toggle(+d.m);
    else if ('finish' in d) finish();
    else if ('next' in d) next(1);
    else if ('undo' in d) undo.pop()?.();
    else if (d.cell) { const [id, i] = d.cell.split(':'), m = missions()[+i], v = !isDone(m, id); apply([[m, id]], v, `${NAME[id]}: ${m.name} ${v ? 'feita' : 'desmarcada'}`); render(); }
    else if (d.col) { const m = missions()[+d.col], r = roster(), v = r.some(id => !isDone(m, id)); apply(r.map(id => [m, id]), v, `${m.name}: ${v ? 'marcada' : 'desmarcada'} em todos`); render(); }
    else if (d.why) { why = d.why; render(); $('#nick').focus(); }
    else if (d.del) {
      const i = (D.blacklist || []).findIndex(q => q.id === d.del); if (i < 0) return;
      const [x] = D.blacklist.splice(i, 1); save(); $('#results').innerHTML = listResults();
      undo.push(() => { D.blacklist.splice(i, 0, x); save(); render(); toast('Desfeito'); }); toast(`${x.nick} saiu da lista`, true);
    }
  }
  let typed = '', typedT = 0;
  function onKey(e) {
    if (locked() || e.altKey || e.metaKey) return;
    const field = e.target.closest && e.target.closest('input, select, textarea');
    if (field) {
      if (field.id !== 'nick') return;
      if (e.key === 'Escape') { query = ''; view = 'play'; render(); }
      else if (e.key === 'Enter' && query.trim()) addNick();
      return;
    }
    if (e.ctrlKey) { if (e.key.toLowerCase() === 'z') { e.preventDefault(); undo.pop()?.(); } return; }
    if (e.key === '/') { e.preventDefault(); view = 'list'; render(); $('#nick').focus(); return; }
    if (e.key === 'Escape') { view = 'play'; return render(); }
    if (view !== 'play' && e.currentTarget === document) return;
    if (e.key === '.') { tab = tab === 'set' ? 'missions' : 'set'; return render(); }
    if (e.currentTarget !== document && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); return move(e.key === 'ArrowLeft' ? -1 : 1); }
    if (/^[1-9]$/.test(e.key)) toggle(+e.key - 1);
    else if (e.key === '0') finish();
    else if (e.key === 'Enter') { if (e.target.matches?.('button:focus-visible:not(.tile)')) return; e.preventDefault(); next(e.shiftKey ? -1 : 1); }
    else if (e.key === 'Backspace') { e.preventDefault(); undo.pop()?.(); }
    else if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const r = roster(), cols = $('.roster') ? getComputedStyle($('.roster')).gridTemplateColumns.split(' ').length : 5;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key], i = r.indexOf(cur) + step;
      if (i >= 0 && i < r.length) { cur = r[i]; render(); }
    } else if (/^\p{L}$/u.test(e.key)) {   // digitar o começo do nome leva ao personagem
      clearTimeout(typedT); typed += norm(e.key); typedT = setTimeout(() => { typed = ''; }, 900);
      const find = q => roster().find(id => norm(NAME[id]).startsWith(q));
      let id = find(typed); if (!id) { typed = norm(e.key); id = find(typed); }
      if (id) { cur = id; render(); }
    }
  }
  function addNick() {
    const q = norm(query); D.blacklist = D.blacklist || [];
    if (D.blacklist.some(e => norm(e.nick) === q)) return toast('Esse nick já está na blacklist.');
    if (D.blacklist.length >= 500) return toast('A lista chegou a 500 nomes. Remova algum.');
    const x = { id: 'b' + Date.now().toString(36), nick: query.trim().slice(0, 32), why, note: '', n: 1, ts: Date.now() };
    D.blacklist.unshift(x); save(); toast(`${x.nick} entrou na blacklist`); query = ''; render();
  }
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  document.addEventListener('input', e => { if (e.target.id === 'nick') { query = e.target.value; $('#results').innerHTML = listResults(); } });

  // usado pela sincronização quando chegam dados da nuvem
  window.GCApp = { set(data, ts) {
    D = data; undo.length = 0; refresh();
    try { localStorage.setItem(KEY, JSON.stringify(D)); localStorage.setItem('gcpanel.ts', String(ts)); } catch (e) { /* segue em memória */ }
    render();
  } };
  addEventListener('storage', e => { if (e.key === KEY && e.newValue) { D = read(); undo.length = 0; refresh(); render(); } });   // outra aba alterou
  const tick = () => { if (refresh()) { undo.length = 0; render(); } };
  setInterval(tick, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); } });
  refresh(); render();
})();
