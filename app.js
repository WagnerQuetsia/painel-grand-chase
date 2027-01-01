/* Painel Grand Chase Classic: tela de seleção de personagem, feita para teclado.
   Dados em localStorage (gcpanel.v1), sincronizados pelo cloud.js. Altera marcações, rotação, blacklist e o set;
   o restante do que está salvo (ordem, ajustes) é preservado como está. */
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
  const SCN = { weekly: 'Semanais', daily: 'Diárias' };
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  // ---------- dados ----------
  let D = read(), view = 'play', tab = 'missions', editing = false, cur = null, query = '';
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
  // zera o que venceu e avança a coluna rotativa 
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

  const resetText = sc => `reseta em ${left(nextReset(sc) - Date.now())}`;

  // ---------- set: itens e edição ----------
  // tipo do espaço: armas, armaduras e acessórios compartilham padrão; brinco e piercing também
  const secKey = sl => ['arma', 'armadura', 'acessorio', 'titulo'].includes(sl.grp) ? sl.grp : sl.id === 'piercing' ? 'earring' : sl.id;
  const baseSlots = () => window.GCSET.DEFSLOTS().map(s => ({ ...s, ...(D.slots || []).find(x => x.id === s.id) }));
  const slotList = () => baseSlots().map(s => ({ ...s, rec: (D.rec || {})[secKey(s)] || s.rec }));   // D.rec: padrão editado na aba Itens
  const gearOf = (id, sid) => ((D.chars || {})[id]?.gear || {})[sid] || {};
  const hidden = id => (D.chars || {})[id]?.hideAttr || {};
  const fmt = (v, p) => p ? v.toFixed(2).replace('.', ',') + '%' : Math.round(v).toLocaleString('pt-BR');
  // % de um atributo = posição do valor entre o mínimo e o máximo da faixa (0 % = mínimo, 100 % = máximo)
  const fracOf = (v, r) => !v || !r ? null : r.hi > r.lo ? Math.min(1, Math.max(0, (v - r.lo) / (r.hi - r.lo))) : null;
  const pctHTML = f => f == null ? '<i class="pct"></i>' : `<i class="pct ${f < .25 ? 'q1' : f < .5 ? 'q2' : f < .85 ? 'q3' : f < .95 ? 'q4' : 'q5'}">${Math.round(f * 100)}%</i>`;
  function slotAvg(sl, g) {   // média das rolagens do item (atributo vazio conta 0)
    const rs = (sl.rec || []).filter(r => r.hi > r.lo);
    if (!rs.length || !Object.keys(g.v || {}).length || fixOf(sl, g.n)?.only) return null;
    return rs.reduce((a, r) => a + (fracOf(g.v[r.k], r) || 0), 0) / rs.length;
  }
  // pct: mostra a coluna de % (nos itens); nos totais ela não existe
  const attrs = (rows, pct) => `<dl class="${pct ? 'pc' : ''}">${rows.map(r => { const off = r.off ? ' class="off" title="Ainda não adquirido"' : ''; return `<dt${off}>${esc(r.k)}</dt><dd${off}>${fmt(r.v, r.p)}</dd>${pct ? pctHTML(fracOf(r.v, r.range)) : ''}`; }).join('')}</dl>`;
  // cadastro de itens: D.catalog[espaço][nome] = { only, list: [{ k, v, p }] }; sobrepõe os fixos que o painel já conhece
  const ATTR_NAMES = ['Ataque', 'Ataque Especial', 'Defesa', 'Defesa Especial', 'HP', 'Vitalidade', 'Acerto Crítico', 'Dano Crítico', 'Dano de Ataque pelas Costas', 'Recuperação de MP/AP', 'Recuperação de HP', 'Resistência a Contaminação', 'Resistência a Dano Crítico', 'Esquiva', 'Ganho de GP'];
  const FLAT = ['Ataque', 'Ataque Especial', 'Defesa', 'Defesa Especial', 'HP', 'Vitalidade'];   // os demais são %
  // as armas extras usam o mesmo cadastro da primeira
  const catalog = sid => /^weapon\d$/.test(sid) ? { ...(D.catalog || {}).weapon, ...(D.catalog || {})[sid] } : (D.catalog || {})[sid] || {};
  const itemNames = sl => [...new Set([...(sl.opts || []), ...Object.keys(catalog(sl.id))])];
  function fixOf(sl, name) {
    if (!name) return null;
    const own = Object.hasOwn(catalog(sl.id), name) ? catalog(sl.id)[name] : null;
    return own ? (own.list.length ? own : null) : window.GCSET.fixOf(sl, name);
  }
  const maskVal = (v, p) => !v ? '' : p ? (+v).toFixed(2).replace('.', ',') + '%' : String(Math.round(v));
  // atributos fixos do personagem: os que ficam de fora (g.off ou além do máximo) vão para o fim da lista
  function fixedState(sl, fxo, g) {
    const max = Math.min(fxo.list.length, fxo.max || (sl.id === 'ring' ? 4 : fxo.list.length));   // anel: no máximo 4
    let have = 0;
    const list = fxo.list.map(f => { const off = (g.off || []).includes(f.k) || have >= max; if (!off) have++; return { ...f, off }; });
    return { max, have, list: list.sort((a, b) => a.off - b.off) };
  }
  const rolls = (sl, fxo) => (sl.rec || []).filter(r => !(fxo && fxo.list.some(f => f.k === r.k)));   // o que é fixo não se digita
  // ordem escolhida pela pessoa (D.attrOrder[tipo] = nomes); o que não estiver lá fica no fim, na ordem original
  function inOrder(sl, list) {
    const o = (D.attrOrder || {})[secKey(sl)]; if (!o) return list;
    const at = r => { const i = o.indexOf(r.k); return i < 0 ? o.length : i; };
    return [...list].sort((a, b) => (a.off || false) - (b.off || false) || at(a) - at(b));
  }
  function moveAttr(sid, from, to) {   // põe o atributo "from" no lugar de "to"
    const sl = slotList().find(x => x.id === sid); if (!sl || from === to) return;
    const shown = [...document.querySelectorAll(`.eslot[data-s="${sid}"] [data-attr]`)].map(e => e.dataset.attr);
    const i = shown.indexOf(from), j = shown.indexOf(to); if (i < 0 || j < 0) return;
    shown.splice(j, 0, ...shown.splice(i, 1));
    D.attrOrder = D.attrOrder || {}; const key = secKey(sl);
    D.attrOrder[key] = [...shown, ...(D.attrOrder[key] || []).filter(k => !shown.includes(k))];
    save(); render();
  }
  function itemRows(id, sl) {   // atributos de um item: os digitados + os fixos
    const g = gearOf(id, sl.id), fxo = fixOf(sl, g.n), rows = [];
    if (!(fxo && fxo.only)) for (const r of rolls(sl, fxo)) if ((g.v || {})[r.k]) rows.push({ k: r.k, v: +g.v[r.k], p: r.p, range: r });
    return inOrder(sl, rows.concat(fxo ? fixedState(sl, fxo, g).list : []));
  }
  const unfolded = new Set();   // itens abertos; começa tudo recolhido (vale para todos os personagens, só em memória)
  const CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  const badge = (sl, g) => {
    const fxo = fixOf(sl, g.n); if (!fxo?.only) return pctHTML(slotAvg(sl, g));
    const { have, max } = fixedState(sl, fxo, g);
    return have === max ? '<i class="pct full">Fixo</i>' : `<i class="pct">${have} de ${max}</i>`;
  };
  const foldBtn = (sl, g) => `<button class="fold" data-fold="${esc(sl.id)}" aria-expanded="${unfolded.has(sl.id)}">${CHEV}<b>${esc(sl.name)}</b><em class="avg">${badge(sl, g)}</em></button>`;
  const foldAll = ids => `<button class="foldall" data-foldall="${ids.join(' ')}">${ids.every(i => unfolded.has(i)) ? 'Recolher todos' : 'Expandir todos'}</button>`;
  function editSlotHTML(id, sl) {
    const g = gearOf(id, sl.id), fxo = fixOf(sl, g.n), hid = hidden(id);
    const refine = !(fxo && fxo.only) && (sl.grp === 'arma' || sl.grp === 'armadura');
    // recolhido: só informa o item; para trocar item ou refino é preciso abrir
    const head = `<h4>${foldBtn(sl, g)}<span>${!unfolded.has(sl.id) ? `<small class="info-item">${esc(g.n || 'Sem item')}${g.l ? ' +' + g.l : ''}</small>` : `<select data-gs aria-label="${esc(sl.name)}: item"><option value="">Sem item</option>${itemNames(sl).map(o => `<option value="${esc(o)}" ${o === g.n ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
      ${refine ? `<label title="Refino (0 a 18)">+<input data-gl inputmode="numeric" maxlength="2" value="${g.l || ''}" placeholder="0" aria-label="${esc(sl.name)}: refino"></label>` : ''}`}</span></h4>`;
    const grip = k => `draggable="true" data-attr="${esc(k)}" title="Arraste para mudar a ordem (ou Alt + ↑ ↓ no campo)"`;
    const inputs = fxo && fxo.only ? '' : inOrder(sl, rolls(sl, fxo)).filter(r => !hid[r.k]).map(r => `<dt ${grip(r.k)}>${esc(r.k)}</dt><dd><input data-gv="${esc(r.k)}" inputmode="${r.p ? 'decimal' : 'numeric'}" autocomplete="off" value="${maskVal((g.v || {})[r.k], r.p)}" data-pct="${maskVal((g.v || {})[r.k], r.p).replace('%', '')}" placeholder="${r.p ? '%' : '–'}" title="De ${fmt(r.lo, r.p)} a ${fmt(r.hi, r.p)}" aria-label="${esc(sl.name + ': ' + r.k)}"></dd>${pctHTML(fracOf((g.v || {})[r.k], r))}`).join('');
    const st = fxo && fixedState(sl, fxo, g);
    const fixed = st ? inOrder(sl, st.list).map(f => { const dim = f.off ? ' class="off"' : '', full = f.off && st.have >= st.max; return `<dt${dim} ${grip(f.k)}><label class="have"${full ? ` title="Máximo de ${st.max}: desmarque outro para trocar"` : ''}><input type="checkbox" data-have="${esc(f.k)}" ${f.off ? '' : 'checked'} ${full ? 'disabled' : ''}>${esc(f.k)}</label></dt><dd${dim} title="Fixo do item">${fmt(f.v, f.p)}</dd><i class="pct"></i>`; }).join('') : '';
    return `<div class="eslot" data-s="${esc(sl.id)}">${head}<dl class="pc"${unfolded.has(sl.id) ? '' : ' hidden'}>${inputs}${fixed}</dl></div>`;
  }
  // ---------- aba Itens: o cadastro, por padrão de atributos ----------
  // armas, armaduras e acessórios têm o mesmo padrão em todos os espaços; as joias são separadas (brinco e piercing juntos)
  function sections() {
    const title = { arma: 'Arma', armadura: 'Armaduras', acessorio: 'Acessórios', titulo: 'Título' }, out = new Map();
    for (const sl of slotList()) {
      const key = secKey(sl);
      if (!out.has(key)) out.set(key, { key, name: title[sl.grp] || (key === 'earring' ? 'Brinco e Piercing' : sl.name), slots: [] });
      out.get(key).slots.push(sl);
    }
    return [...out.values()];
  }
  const section = key => sections().find(x => x.key === key);
  const secNames = sec => [...new Set(sec.slots.flatMap(itemNames))];
  const ownerOf = (sec, name) => sec.slots.find(sl => Object.hasOwn(catalog(sl.id), name)) || sec.slots.find(sl => (sl.opts || []).includes(name)) || sec.slots[0];
  function itemHTML(sec, name) {
    const fxo = fixOf(ownerOf(sec, name), name), editingThis = form && !form.pat && form.key === sec.key && form.old === name;
    if (editingThis) return `<li>${formHTML(sec)}</li>`;
    return `<li><div class="ihead"><b>${esc(name)}</b><small>${!fxo ? 'Roletável' : fxo.only ? 'Fixo' : 'Fixo e roletável'}</small><button class="mini-btn" data-itemedit="${esc(sec.key)}" data-name="${esc(name)}">Editar</button></div>
      ${fxo ? `<dl>${fxo.list.map(f => `<dt>${esc(f.k)}</dt><dd>${fmt(f.v, f.p)}</dd>`).join('')}</dl>${fxo.max && fxo.max < fxo.list.length ? `<p class="hint">Máximo de ${fxo.max} por personagem</p>` : ''}` : ''}</li>`;
  }
  const opened = new Set();   // tipos abertos na aba Itens (começa tudo recolhido)
  function itemsHTML() {
    const all = sections(), every = all.every(x => opened.has(x.key));
    return `<div class="catalog"><div class="allbtns"><button class="mini-btn" data-secall="open"${every ? ' disabled' : ''}>Expandir todos</button><button class="mini-btn" data-secall="close"${opened.size ? '' : ' disabled'}>Recolher todos</button></div><div class="cols">${all.map(sec => {
      const rec = sec.slots[0].rec || [], adding = form && !form.pat && form.key === sec.key && !form.old;
      const open = opened.has(sec.key);
      const head = `<h3><button class="fold" data-sectoggle="${esc(sec.key)}" aria-expanded="${open}">${CHEV}<b>${esc(sec.name)}</b><small>${secNames(sec).length} ${secNames(sec).length === 1 ? 'item' : 'itens'}</small></button></h3>`;
      if (!open) return `<section class="isec" data-sec="${esc(sec.key)}">${head}</section>`;
      return `<section class="isec" data-sec="${esc(sec.key)}">${head}
        ${sec.slots.length > 1 && sec.key !== 'arma' ? `<p class="hint">${sec.slots.map(x => esc(x.name)).join(', ')}</p>` : ''}
        ${form && form.pat && form.key === sec.key ? patHTML() : rec.length ? `<details><summary>Padrão de atributos que rolam${(D.rec || {})[sec.key] ? ' (editado)' : ''}</summary><dl>${rec.map(r => `<dt>${esc(r.k)}</dt><dd>${fmt(r.lo, r.p)} a ${fmt(r.hi, r.p)}</dd>`).join('')}</dl><button class="mini-btn" data-patedit="${esc(sec.key)}">Editar padrão</button></details>` : ''}
        <ul>${secNames(sec).map(n => itemHTML(sec, n)).join('')}</ul>
        ${adding ? formHTML(sec) : `<button class="mini-btn" data-itemnew="${esc(sec.key)}">+ Novo item</button>`}</section>`;
    }).join('')}</div></div>`;
  }

  // formulário de cadastro
  let form = null;   // { key (seção), old, name, fixed, rolls, max, rows: [{ k, v, p }] }
  function openForm(key, name) {
    const sec = section(key), sl = name ? ownerOf(sec, name) : sec.slots[0], fxo = name ? fixOf(sl, name) : null;
    form = { key, old: name || null, name: name || '', fixed: name ? !!fxo : true, rolls: !!fxo && !fxo.only, max: String(fxo?.max || (fxo && sl.id === 'ring' && fxo.list.length > 4 ? 4 : '')), rows: fxo ? fxo.list.map(f => ({ k: f.k, v: maskVal(f.v, f.p), p: !!f.p })) : [{ k: '', v: '', p: false }] };
    render(); $('.iform')?.scrollIntoView({ block: 'nearest' }); $('.iform [data-f="name"]')?.focus();
  }
  const isBuiltin = (sec, name) => !!name && sec.slots.some(sl => (sl.opts || []).includes(name));
  function openPattern(key) {
    form = { pat: true, key, rows: section(key).slots[0].rec.map(r => ({ k: r.k, lo: maskVal(r.lo, r.p), hi: maskVal(r.hi, r.p), p: !!r.p })) };
    render(); $('.iform')?.scrollIntoView({ block: 'nearest' }); $('.iform [data-f="lo"]')?.focus();
  }
  function patHTML() {
    const cell = (r, f, label) => `<input data-f="${f}" inputmode="decimal" value="${esc(r[f])}" placeholder="${label}${r.p ? ' %' : ''}" aria-label="${esc(r.k)}: ${label}">`;
    return `<div class="iform pform"><datalist id="attrnames">${ATTR_NAMES.map(a => `<option value="${esc(a)}">`).join('')}</datalist>
      <div class="frow head"><span>Atributo, mínimo e máximo</span></div>
      ${form.rows.map((r, i) => `<div class="frow" data-i="${i}"><input data-f="k" list="attrnames" value="${esc(r.k)}" placeholder="Atributo" aria-label="Atributo">${cell(r, 'lo', 'mínimo')}${cell(r, 'hi', 'máximo')}<label title="Valor em porcentagem"><input type="checkbox" data-f="p" ${r.p ? 'checked' : ''}>%</label><button class="mini-btn" data-rowdel="${i}" aria-label="Tirar atributo">×</button></div>`).join('')}
      <button class="mini-btn" data-rowadd>+ atributo</button>
      <div class="fbtns"><button class="mini-btn strong" data-formsave>Salvar padrão</button><button class="mini-btn" data-formcancel>Cancelar</button>${(D.rec || {})[form.key] ? '<button class="mini-btn danger" data-patreset>Voltar ao original</button>' : ''}</div></div>`;
  }
  function setPattern(rec, text) {   // rec = null volta ao original
    const key = form.key, before = JSON.stringify((D.rec || {})[key] || null);
    const put = v => { D.rec = D.rec || {}; if (v) D.rec[key] = v; else delete D.rec[key]; };
    put(rec);
    undo.push(() => { put(JSON.parse(before)); save(); render(); toast('Desfeito'); });
    save(); closeForm(); toast(text, true);
  }
  function savePattern() {
    const n = v => Math.round((+String(v).replace('%', '').replace(',', '.') || 0) * 100) / 100;
    const rec = form.rows.map(r => ({ k: r.k.trim().slice(0, 32), lo: n(r.lo), hi: n(r.hi), p: r.p })).filter(r => r.k);
    if (!rec.length) return toast('Deixe ao menos um atributo.');
    const bad = rec.find(r => r.hi <= 0 || r.lo > r.hi);
    if (bad) return toast(`${bad.k}: informe um máximo maior que o mínimo.`);
    if (new Set(rec.map(r => r.k)).size < rec.length) return toast('Há atributo repetido.');
    setPattern(rec, 'Padrão salvo');
  }
  function formHTML(sec) {
    const builtin = isBuiltin(sec, form.old);
    return `<div class="iform"><label>Nome<input data-f="name" maxlength="32" value="${esc(form.name)}" ${builtin ? 'readonly' : ''} placeholder="Nome do item"></label>
      <div class="kind" role="radiogroup" aria-label="Tipo do item"><label><input type="radio" name="kind" data-f="fixed" value="1" ${form.fixed ? 'checked' : ''}> Atributos fixos</label><label><input type="radio" name="kind" data-f="fixed" value="" ${form.fixed ? '' : 'checked'}> Roletáveis</label></div>
      ${form.fixed ? `<datalist id="attrnames">${ATTR_NAMES.map(a => `<option value="${esc(a)}">`).join('')}</datalist>
        ${form.rows.map((r, i) => `<div class="frow" data-i="${i}"><input data-f="k" list="attrnames" value="${esc(r.k)}" placeholder="Atributo" aria-label="Atributo"><input data-f="v" inputmode="decimal" value="${esc(r.v)}" placeholder="${r.p ? 'Valor %' : 'Valor'}" aria-label="Valor"><label title="Valor em porcentagem"><input type="checkbox" data-f="p" ${r.p ? 'checked' : ''}>%</label><button class="mini-btn" data-rowdel="${i}" aria-label="Tirar atributo">×</button></div>`).join('')}
        <button class="mini-btn" data-rowadd>+ atributo</button>
        <label>Máximo por personagem<input data-f="max" inputmode="numeric" maxlength="2" value="${esc(form.max)}" placeholder="todos"></label>
        <label class="chk"><input type="checkbox" data-f="rolls" ${form.rolls ? 'checked' : ''}> Também tem atributos que rolam</label>` : '<p class="hint">Você digita os valores em cada personagem; o % usa a faixa deste espaço.</p>'}
      <div class="fbtns"><button class="mini-btn strong" data-formsave>Salvar item</button><button class="mini-btn" data-formcancel>Cancelar</button>${form.old && !builtin ? '<button class="mini-btn danger" data-formdel>Excluir</button>' : ''}</div></div>`;
  }
  const closeForm = () => {
    const { key, old, pat } = form; form = null; render();
    if (pat) return $(`[data-patedit="${key}"]`)?.closest('details').querySelector('summary').focus();
    (old ? [...document.querySelectorAll(`.isec[data-sec="${key}"] [data-itemedit]`)].find(b => b.dataset.name === old) : $(`[data-itemnew="${key}"]`))?.focus();
  };
  const everyGear = (sid, fn) => { for (const c of Object.values(D.chars || {})) if (c.gear && c.gear[sid]) fn(c.gear[sid], c.gear); };
  function saveForm() {
    if (form.pat) return savePattern();
    const sec = section(form.key), name = form.name.trim().slice(0, 32);
    if (!name) return toast('Dê um nome ao item.');
    if (name !== form.old && secNames(sec).includes(name)) return toast('Já existe um item com esse nome aqui.');
    const list = !form.fixed ? [] : form.rows.map(r => ({ k: r.k.trim().slice(0, 32), v: Math.round((+String(r.v).replace('%', '').replace(',', '.') || 0) * 100) / 100, p: r.p })).filter(r => r.k && r.v > 0);
    if (form.fixed && !list.length) return toast('Informe ao menos um atributo com valor.');
    D.catalog = D.catalog || {};
    for (const sl of sec.slots) {
      const items = D.catalog[sl.id] = D.catalog[sl.id] || {};
      if (form.old && form.old !== name) { delete items[form.old]; everyGear(sl.id, g => { if (g.n === form.old) g.n = name; }); }
      items[name] = { only: form.fixed && !form.rolls, list, ...(+form.max > 0 && +form.max < list.length ? { max: +form.max } : {}) };
    }
    save(); toast(`${name} salvo`); closeForm();
  }
  function deleteItem() {
    const sec = section(form.key), name = form.old, before = JSON.stringify([D.catalog, D.chars]);
    for (const sl of sec.slots) {
      delete D.catalog?.[sl.id]?.[name];
      everyGear(sl.id, (g, all) => { if (g.n !== name) return; g.n = ''; delete g.off; if (!g.l && !Object.keys(g.v || {}).length) delete all[sl.id]; });
    }
    undo.push(() => { [D.catalog, D.chars] = JSON.parse(before); save(); render(); toast('Desfeito'); });
    save(); closeForm(); toast(`${name} excluído`, true);
  }
  function formInput(t, typed) {
    const f = t.dataset.f, row = t.closest('.frow'), r = row && form.rows[+row.dataset.i];
    if (f === 'name') form.name = t.value;
    else if (f === 'fixed') { if (t.checked) { form.fixed = !!t.value; render(); $(`.iform [data-f="fixed"][value="${t.value}"]`)?.focus(); } }
    else if (f === 'rolls') form.rolls = t.checked;
    else if (f === 'max') form.max = t.value = t.value.replace(/\D/g, '');
    else if (f === 'p') {   // os valores da linha ganham ou perdem o %
      r.p = t.checked;
      for (const k of ['v', 'lo', 'hi']) { const x = String(r[k] || '').replace('%', ''); r[k] = x && r.p ? x + '%' : x; }
      render();
    }
    else if (f === 'v' || f === 'lo' || f === 'hi') {
      if (r.p) withPct(t, t.value.replace(/[^\d,.]/g, ''), typed);
      r[f] = t.value;
    }
    else if (f === 'k') { r.k = t.value; if (ATTR_NAMES.includes(t.value)) { r.p = !FLAT.includes(t.value); $('[data-f="p"]', row).checked = r.p; } }
  }
  // categorias do set; cada lista interna é uma coluna na edição em tela larga
  const CATS = [[['arma', 'Armas'], ['armadura', 'Armadura']], [['acessorio', 'Acessórios']], [['joia', 'Joias']], [['titulo', 'Título']]];
  // cada personagem tem de 1 a 4 armas: aparecem a primeira, as já preenchidas e as que foram adicionadas
  const MAXW = 4, weaponNo = sid => sid === 'weapon' ? 1 : +(/^weapon(\d)$/.exec(sid) || [])[1] || 0;
  const weapons = id => Math.min(MAXW, Math.max(1, (D.chars || {})[id]?.weapons || 1, ...Object.keys((D.chars || {})[id]?.gear || {}).map(weaponNo)));
  const charSlots = id => slotList().filter(sl => weaponNo(sl.id) <= weapons(id));
  const weaponBtns = n => `<div class="wbtns">${n < MAXW ? '<button class="mini-btn" data-weapon="1">+ Arma</button>' : ''}${n > 1 ? `<button class="mini-btn" data-weapon="-1">Tirar arma ${n}</button>` : ''}</div>`;
  function changeWeapons(step) {
    const before = JSON.stringify((D.chars || {})[cur] || null), n = weapons(cur), at = cur;
    D.chars = D.chars || {}; const c = D.chars[cur] = D.chars[cur] || {};
    const had = step < 0 && c.gear && c.gear['weapon' + n];
    if (step < 0 && c.gear) delete c.gear['weapon' + n];
    c.weapons = Math.min(MAXW, Math.max(1, n + step));
    if (step > 0) unfolded.add('weapon' + c.weapons);
    if (had) undo.push(() => { D.chars[at] = JSON.parse(before); cur = at; save(); render(); toast('Desfeito'); });
    save(); render(); if (had) toast(`Arma ${n} tirada`, true);
    $(step > 0 ? `[data-fold="weapon${c.weapons}"]` : '[data-weapon]')?.focus();
  }
  function byCategory(slots, html, extra = {}) {   // html(espaço) devolve '' quando não há o que mostrar
    return CATS.map(col => col.map(([grp, name]) => { const body = slots.filter(sl => sl.grp === grp).map(html).join(''); return body ? `<section class="cat"><h5>${name}</h5>${body}${extra[grp] || ''}</section>` : ''; }).join(''))
      .filter(Boolean).map(col => `<div class="col">${col}</div>`).join('');
  }
  function setHTML(id) {
    const slots = charSlots(id);
    const toggle = `<button class="editbtn" data-edit aria-pressed="${editing}">${editing ? 'Concluir edição' : 'Editar set'}</button>`;
    if (editing) return `<div class="set editing">${toggle}<button class="mini-btn tolist" data-view="items">Cadastrar ou editar itens</button><h3 class="ih">Itens ${foldAll(slots.map(x => x.id))}</h3><div class="ecols">${byCategory(slots, sl => editSlotHTML(id, sl), { arma: weaponBtns(weapons(id)) })}</div></div>`;
    const ids = [], none = [], hid = hidden(id);
    const items = byCategory(slots, sl => {
      const g = gearOf(id, sl.id), rows = itemRows(id, sl);
      if (rows.length || g.n) { ids.push(sl.id); return `<h4>${foldBtn(sl, g)}<small>${esc(g.n || '')}${g.l ? ' +' + g.l : ''}</small></h4>${!unfolded.has(sl.id) ? '' : attrs(rows.filter(r => !hid[r.k]), true)}`; }
      none.push(sl.name); return '';
    });
    return `<div class="set">${toggle}${items ? `<h3 class="ih">Itens ${foldAll(ids)}</h3>${items}<p class="none">${none.length ? 'Vazio: ' + none.map(esc).join(', ') : ''}</p>` : '<p class="nobody">Nenhum item cadastrado para este personagem.</p>'}</div>`;
  }
  // grava o campo alterado; valores fora da faixa do jogo vão para o limite
  function setChange(t) {
    const box = t.closest('.eslot'); if (!box || !cur) return;
    const sl = slotList().find(x => x.id === box.dataset.s);
    D.chars = D.chars || {}; const c = D.chars[cur] = D.chars[cur] || {}; c.gear = c.gear || {};
    const g = c.gear[sl.id] = c.gear[sl.id] || { n: '', l: 0, v: {} }; g.v = g.v || {};
    if (t.dataset.gs != null) { g.n = t.value; delete g.off; }
    else if (t.dataset.have != null) {
      const off = new Set(fixedState(sl, fixOf(sl, g.n), g).list.filter(f => f.off).map(f => f.k)); t.checked ? off.delete(t.dataset.have) : off.add(t.dataset.have);
      if (off.size) g.off = [...off]; else delete g.off;
    }
    else if (t.dataset.gl != null) { g.l = Math.min(18, Math.max(0, parseInt(t.value, 10) || 0)); t.value = g.l || ''; }
    else {
      const r = (sl.rec || []).find(x => x.k === t.dataset.gv); if (!r) return;
      let x = +t.value.replace('%', '').replace(',', '.') || 0;
      if (x > 0 && r.hi > r.lo) x = Math.min(r.hi, Math.max(r.lo, x));
      x = x > 0 ? r.p ? Math.round(x * 100) / 100 : Math.round(x) : 0;
      if (x) g.v[r.k] = x; else delete g.v[r.k];
      t.value = maskVal(x, r.p);
      t.closest('dd').nextElementSibling.outerHTML = pctHTML(fracOf(x, r));
      box.querySelector('.avg').innerHTML = pctHTML(slotAvg(sl, g));
    }
    if (!g.n && !g.l && !Object.keys(g.v).length) delete c.gear[sl.id];
    save();
    if (t.dataset.gs != null) { render(); $(`.eslot[data-s="${sl.id}"] [data-gs]`)?.focus(); }   // o item pode trazer atributos fixos
    else if (t.dataset.have != null) render();
  }
  // enquanto digita: só números; nos percentuais a vírgula entra sozinha (666 vira 6,66)
  // mantém o % no fim do campo, com o cursor antes dele; apagar em cima do % apaga o último número
  function withPct(t, text, typed) {
    const back = typed === 'deleteContentBackward' && !t.value.includes('%') && t.dataset.pct === text;
    const body = back ? text.slice(0, -1).replace(/,$/, '') : text;
    t.value = body ? body + '%' : '';
    t.dataset.pct = body;
    t.setSelectionRange(body.length, body.length);
  }
  function sanitize(t, typed) {
    let x = t.value.replace('%', '');
    if (t.dataset.gv != null && t.inputMode === 'decimal') {
      const sl = slotList().find(q => q.id === t.closest('.eslot').dataset.s), r = (sl.rec || []).find(q => q.k === t.dataset.gv);
      const whole = r && r.hi >= 1 ? String(Math.floor(r.hi)).length : 1, d = x.replace(/\D/g, '').slice(0, whole + 2);
      x = d.length > whole ? d.slice(0, whole) + ',' + d.slice(whole) : d;
      return withPct(t, x, typed);
    }
    x = x.replace(/\D/g, '').slice(0, 5);
    if (x !== t.value) t.value = x;
  }
  function focusHTML(mini) {
    const ms = missions(), id = cur;
    if (!id) return `<p class="nobody">Nenhum personagem ativo.</p>`;
    const n = pending(id, ms);
    const keys = sc => ms.map((m, i) => m.sc !== sc ? '' : `<button class="key ${sc}" data-m="${i}" aria-pressed="${isDone(m, id)}"><span>${esc(m.name)}</span></button>`).join('');
    const head = `<div class="who" style="--c:${color(id)}">${mini ? '<button class="step" data-step="-1" aria-label="Personagem anterior">&lt;</button>' : ''}${face(id)}<div class="info"><h2>${esc(NAME[id])}</h2><p>${mini ? '' : esc(cls(id))}${n ? '' : `${mini ? '' : '<br>'}<b class="ok">tudo feito</b>`}</p></div>${mini ? '<button class="step" data-step="1" aria-label="Próximo personagem">&gt;</button>' : ''}</div>`;
    const tabs = mini ? '' : `<div class="tabs" role="group" aria-label="O que mostrar"><button data-tab="missions" aria-pressed="${tab === 'missions'}">Missões</button><button data-tab="set" aria-pressed="${tab === 'set'}">Set <kbd>.</kbd></button></div>`;
    if (!mini && tab === 'set') return head + tabs + setHTML(id);
    return head + tabs + `${['weekly', 'daily'].map(sc => ms.some(m => m.sc === sc) ? `<h3>${SCN[sc]}<small>${resetText(sc)}</small></h3><div class="keys">${keys(sc)}</div>` : '').join('')}
      <div class="acts">${n ? '<button data-finish><kbd>0</kbd> Marcar tudo</button>' : ''}<button data-next><kbd>Enter</kbd> Próximo pendente</button>${undo.length ? '<button data-undo><kbd>⌫</kbd> Desfazer</button>' : ''}</div>`;
  }
  function playHTML() {
    const ms = missions(), r = roster();
    return `<div class="play${editing && tab === 'set' ? ' wide' : ''}"><div class="roster" role="listbox" aria-label="Personagens">${r.map(id => {
      const n = pending(id, ms);
      return `<button class="tile${id === cur ? ' cur' : ''}${n ? '' : ' full'}" role="option" aria-selected="${id === cur}" data-c="${id}" title="${esc(NAME[id])}" style="--c:${color(id)}">
        <span class="pic">${face(id)}</span><span class="nm">${esc(NAME[id])}</span>${notches(id, ms)}</button>`;
    }).join('')}</div><section class="focus" data-c="${cur}">${focusHTML()}</section></div>`;
  }
  function matches() {
    const q = norm(query), all = D.blacklist || [];
    return q ? all.filter(e => norm(e.nick).includes(q)) : all;
  }
  function listResults() {
    const q = norm(query), found = matches(), exact = (D.blacklist || []).find(e => norm(e.nick) === q);
    const verdict = !q ? '' : exact
      ? `<p class="verdict bad"><b>${esc(exact.nick)}</b> está na blacklist.</p>`
      : `<p class="verdict ${found.length ? 'near' : 'good'}">${found.length ? `Nenhum nick igual a <b>${esc(query.trim())}</b>, mas há parecidos abaixo.` : `<b>${esc(query.trim())}</b> não está na blacklist.`}<span><kbd>Enter</kbd> adicionar</span></p>`;
    return verdict + (found.length ? `<ul>${found.map(e => `<li><b>${esc(e.nick)}</b><span class="note">${esc(e.note || '')}</span><button data-del="${esc(e.id)}" title="Tirar da lista">Remover</button></li>`).join('')}</ul>`
      : q ? '' : '<p class="nobody">Ninguém na lista. Digite um nick acima para adicionar o primeiro.</p>');
  }
  const listHTML = () => `<div class="black"><input id="nick" type="search" maxlength="32" autocomplete="off" spellcheck="false" placeholder="Digite o nick para conferir" aria-label="Nick do jogador" value="${esc(query)}">
    <div id="results">${listResults()}</div></div>`;

  // no celular o painel abre na tela compacta (a mesma da mini janela), com opção de ver tudo
  const phone = matchMedia('(max-width: 600px), (pointer: coarse) and (max-height: 500px)');
  let wantFull = false;
  const compact = () => phone.matches && !wantFull;
  phone.addEventListener('change', () => render());
  function render() {
    const r = roster(), ms = missions();
    if (!r.includes(cur)) cur = r.find(id => pending(id, ms)) || r[0] || null;
    const keep = view === 'list' && document.activeElement?.id === 'nick';
    if (view !== 'items') form = null;
    const a = document.activeElement, row = a?.closest('.frow'), at = !a?.matches('input') ? '' : a.closest('.iform') ? `.iform ${row ? `.frow[data-i="${row.dataset.i}"] ` : ''}[data-f="${a.dataset.f}"]${a.type === 'radio' ? `[value="${a.value}"]` : ''}`
      : a.closest('.eslot') ? `.eslot[data-s="${a.closest('.eslot').dataset.s}"] ${['gv', 'gl', 'have'].filter(k => k in a.dataset).map(k => `[data-${k}="${a.dataset[k]}"]`).join('')}` : '';
    const scrolled = $('.catalog')?.scrollTop || 0;
    const panel = $('.focus'), top = panel && panel.dataset.c === cur ? panel.scrollTop : 0;
    document.body.classList.toggle('phone', phone.matches);
    document.body.classList.toggle('compact', compact());
    $('#mode').textContent = compact() ? 'Painel completo' : 'Tela compacta';
    $('#view').innerHTML = compact() ? `<section class="focus mini" data-c="${cur}">${focusHTML(true)}</section>` : view === 'list' ? listHTML() : view === 'items' ? itemsHTML() : playHTML();
    if (scrolled && $('.catalog')) $('.catalog').scrollTop = scrolled;
    if (top) $('.focus').scrollTop = top;
    if (at) $(at)?.focus();
    if (keep) { const i = $('#nick'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-current', String(b.dataset.view === view));
    summary(r, ms); renderMini();
  }
  // o que falta aparece no topo, no título da aba e no ícone (visível no alt+tab)
  function summary(r = roster(), ms = missions()) {
    const count = sc => r.reduce((a, id) => a + pending(id, ms.filter(m => m.sc === sc)), 0), w = count('weekly'), d = count('daily');
    $('#score').innerHTML = [['weekly', w], ['daily', d]].map(([sc, n]) => `<span class="${sc}">${SCN[sc]} <b>${n || '✓'}</b><small>${resetText(sc)}</small></span>`).join('');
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
    else if (b.id === 'mode') { wantFull = !wantFull; view = 'play'; tab = 'missions'; editing = false; render(); }
    else if (d.c) { cur = d.c; render(); }
    else if (d.step) move(+d.step);
    else if (d.tab) { tab = d.tab; editing = false; render(); }
    else if (d.edit != null) { editing = !editing; render(); }
    else if (d.itemedit) openForm(d.itemedit, d.name);
    else if (d.itemnew) openForm(d.itemnew);
    else if (d.sectoggle) { opened.has(d.sectoggle) ? opened.delete(d.sectoggle) : opened.add(d.sectoggle); if (form?.key === d.sectoggle) form = null; render(); $(`[data-sectoggle="${d.sectoggle}"]`)?.focus(); }
    else if (d.secall) { if (d.secall === 'open') for (const x of sections()) opened.add(x.key); else { opened.clear(); form = null; } render(); }
    else if (d.weapon) changeWeapons(+d.weapon);
    else if (d.patedit) openPattern(d.patedit);
    else if ('patreset' in d) setPattern(null, 'Padrão original restaurado');
    else if ('rowadd' in d) { form.rows.push({ k: '', v: '', lo: '', hi: '', p: false }); render(); [...document.querySelectorAll('.frow [data-f="k"]')].pop()?.focus(); }
    else if (d.rowdel != null) { form.rows.splice(+d.rowdel, 1); render(); }
    else if ('formsave' in d) saveForm();
    else if ('formcancel' in d) closeForm();
    else if ('formdel' in d) deleteItem();
    else if (d.fold) { unfolded.has(d.fold) ? unfolded.delete(d.fold) : unfolded.add(d.fold); render(); $(`[data-fold="${d.fold}"]`)?.focus(); }
    else if (d.foldall != null) { const ids = d.foldall.split(' '), all = ids.every(i => unfolded.has(i)); for (const i of ids) all ? unfolded.delete(i) : unfolded.add(i); render(); $('[data-foldall]')?.focus(); }
    else if (d.m != null) toggle(+d.m);
    else if ('finish' in d) finish();
    else if ('next' in d) next(1);
    else if ('undo' in d) undo.pop()?.();
    else if (d.del) {
      const i = (D.blacklist || []).findIndex(q => q.id === d.del); if (i < 0) return;
      const [x] = D.blacklist.splice(i, 1); save(); $('#results').innerHTML = listResults();
      undo.push(() => { D.blacklist.splice(i, 0, x); save(); render(); toast('Desfeito'); }); toast(`${x.nick} saiu da lista`, true);
    }
  }
  let typed = '', typedT = 0;
  function onKey(e) {
    if (locked() || e.metaKey || (e.altKey && !e.target.closest?.('.eslot'))) return;
    if (form && !e.target.closest?.('.iform')) { if (e.key === 'Escape') closeForm(); return; }   // cadastro aberto: sem atalhos
    const field = e.target.closest && e.target.closest('input, select, textarea');
    if (field) {
      if (field.closest('.iform')) {
        if (e.key === 'Escape') closeForm(); else if (e.key === 'Enter') { e.preventDefault(); saveForm(); }
        return;
      }
      if (field.closest('.eslot')) {
        const name = field.dataset.gv ?? field.dataset.have;
        if (e.altKey && name != null && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault(); const sid = field.closest('.eslot').dataset.s, all = [...field.closest('dl').querySelectorAll('[data-attr]')].map(x => x.dataset.attr);
          const to = all[all.indexOf(name) + (e.key === 'ArrowUp' ? -1 : 1)]; if (to) moveAttr(sid, name, to);
          return;
        }
        if (e.key === 'Escape') { field.blur(); editing = false; render(); }
        else if (e.key === 'Enter') {
          e.preventDefault(); const all = [...document.querySelectorAll('.eslot input, .eslot select')].filter(x => x.offsetParent);
          all[all.indexOf(field) + (e.shiftKey ? -1 : 1)]?.focus();
        }
        return;
      }
      if (field.id !== 'nick') return;
      if (e.key === 'Escape') { query = ''; view = 'play'; render(); }
      else if (e.key === 'Enter' && query.trim()) addNick();
      return;
    }
    if (e.ctrlKey) { if (e.key.toLowerCase() === 'z') { e.preventDefault(); undo.pop()?.(); } return; }
    if (e.key === '/') { e.preventDefault(); view = 'list'; render(); $('#nick').focus(); return; }
    if (e.key === 'Escape') { view = 'play'; return render(); }
    if (view !== 'play' && e.currentTarget === document) return;
    if (e.key === '.') { tab = tab === 'set' ? 'missions' : 'set'; editing = false; return render(); }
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
    const x = { id: 'b' + Date.now().toString(36), nick: query.trim().slice(0, 32), note: '', n: 1, ts: Date.now() };
    D.blacklist.unshift(x); save(); toast(`${x.nick} entrou na blacklist`); query = ''; render();
  }
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  document.addEventListener('change', e => { if (e.target.closest('.eslot')) setChange(e.target); });
  let dragged = null;   // { sid, k }
  const dropOn = e => { const t = e.target.closest?.('.eslot [data-attr]'); return dragged && t && t.closest('.eslot').dataset.s === dragged.sid ? t : null; };
  document.addEventListener('dragstart', e => { const t = e.target.closest?.('.eslot [data-attr]'); if (!t) return; dragged = { sid: t.closest('.eslot').dataset.s, k: t.dataset.attr }; e.dataTransfer.setData('text/plain', dragged.k); e.dataTransfer.effectAllowed = 'move'; });
  document.addEventListener('dragover', e => { const t = dropOn(e); if (!t) return; e.preventDefault(); for (const o of document.querySelectorAll('.over')) o.classList.remove('over'); t.classList.add('over'); });
  document.addEventListener('drop', e => { const t = dropOn(e); if (!t) return; e.preventDefault(); const d = dragged; dragged = null; moveAttr(d.sid, d.k, t.dataset.attr); });
  document.addEventListener('dragend', () => { dragged = null; for (const o of document.querySelectorAll('.over')) o.classList.remove('over'); });
  document.addEventListener('focusin', e => { const t = e.target; if (t.matches('.eslot input:not([type="checkbox"])') && !t.closest('.iform')) { t.dataset.pct = t.value.replace('%', ''); t.select(); } });
  document.addEventListener('focusout', e => { const t = e.target; if (t.matches('.eslot input[inputmode="decimal"]') && t.value && !t.value.includes('%')) t.value += '%'; });
  document.addEventListener('input', e => { if (e.target.closest('.iform')) formInput(e.target, e.inputType); else if (e.target.matches('.eslot input:not([type="checkbox"])')) sanitize(e.target, e.inputType); });
  document.addEventListener('input', e => { if (e.target.id === 'nick') { query = e.target.value; $('#results').innerHTML = listResults(); } });

  // usado pela sincronização quando chegam dados da nuvem
  window.GCApp = { set(data, ts) {
    D = data; undo.length = 0; refresh();
    try { localStorage.setItem(KEY, JSON.stringify(D)); localStorage.setItem('gcpanel.ts', String(ts)); } catch (e) { /* segue em memória */ }
    render();
  } };
  addEventListener('storage', e => { if (e.key === KEY && e.newValue) { D = read(); undo.length = 0; refresh(); render(); } });   // outra aba alterou
  const tick = () => {
    if (refresh()) { undo.length = 0; return render(); }
    summary(); renderMini();   // atualiza a contagem até o reset
    if (compact() && !locked()) render();
  };
  setInterval(tick, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); } });
  refresh(); render();
})();
