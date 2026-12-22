/* Painel Grand Chase Classic — controle de personagens, missões e (futuramente) itens. */
(function () {
  'use strict';

  // ---------- Dados base ----------
  // id = nome do arquivo em nerfas.com/portraits; nomes de exibição na versão em português (BR)
  const CHARS = [
    ['elesis', 'Elesis'], ['lire', 'Lire'], ['arme', 'Arme'], ['las', 'Lass'], ['ryan', 'Ryan'],
    ['ronan', 'Ronan'], ['amy', 'Amy'], ['jin', 'Jin'], ['sieg', 'Sieghart'], ['mari', 'Mari'],
    ['dio', 'Dio'], ['zero', 'Zero'], ['ley', 'Rey'], ['lupus', 'Lupus'], ['rin', 'Lin'],
    ['asin', 'Azin'], ['lime', 'Holy'], ['edel', 'Edel'], ['beigas', 'Veigas'], ['uno', 'Uno'],
    ['decanee', 'Decane'], ['ai', 'Ai'], ['kallia', 'Kallia'], ['iris', 'Iris'], ['ereb', 'Ereb'],
  ].map(([id, name]) => ({ id, name }));

  // Classes (promoções) e cores de cada personagem — vêm de chars-data.js
  const INFO = window.CHAR_INFO || {};
  const clsList = id => (INFO[id] && INFO[id].classes) || [];
  const lastCls = id => Math.max(clsList(id).length - 1, 0);

  const BL_MAX = 500, BL_WHY = { ausente: 'Ausente', ajuda: 'Não ajuda', ambos: 'Ausente e não ajuda' };
  const MODULES = [
    { id: 'missoes', label: 'Missões', ready: true,
      icon: '<path d="M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>' },
    { id: 'personagens', label: 'Personagens', ready: true,
      icon: '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8"/>' },
    { id: 'itens', label: 'Materiais', icon: '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8zM3.3 7.5L12 12.5l8.7-5M12 22V12.5"/>',
      ready: true },
    { id: 'blacklist', label: 'Blacklist', ready: true,
      icon: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>' },
  ];

  const DEFAULTS = () => ({
    v: 7,
    theme: 'aurora',
    // reset do servidor: horário + dia da semana (semanal) + fuso ('local' ou minutos a leste do UTC)
    reset: { hour: 0, minute: 0, weekDay: 1, tz: 'local' },
    order: CHARS.map(c => c.id),         // ordem única dos personagens (arraste ou use ↑ ↓)
    defaultOrder: null,                  // "minha ordem padrão" (ids) salva nas configurações
    hidden: {},                          // colunas de missão ocultas: { [taskId]: true }
    rotSeen: 0,                          // semana (reset) em que a rotação do Vazio foi confirmada
    eqHide: {},                          // derivado de eqItems: categorias totalmente ocultas (armadura, arma, acessorio, titulo, joia)
    paneHide: {},                        // Missões lado a lado: painéis ocultos { weekly?, daily? }
    eqItems: {},                         // itens (espaços) ocultos no modal: { [slotId]: true }
    charView: 'cards',                   // Personagens: 'cards' | 'tabela'
    slots: DEFSLOTS(),                   // espaços fixos, na ordem do jogo (grp = arma | armadura | acessorio | joia)
    // cls = índice da classe (promoção); gear = { [slotId]: { n: nome, l: aprimoramento +N, v: { [atributo]: valor atual } } }; slots[].rec = atributos recomendados [{k, lo, hi, p}]
    chars: Object.fromEntries(CHARS.map(c => [c.id, { on: true, level: 90, awk: 0, cls: lastCls(c.id), gear: {}, runes: {}, note: '', hideAttr: {} }])),
    // grp:'vazio' agrupa as missões do Vazio; rotOpts/rotSel = coluna única "V rot." (qual de V1/V2/V3 está valendo na semana)
    tasks: {
      weekly: [
        { id: 'vr', name: 'V rot.', grp: 'vazio', rotOpts: ['V1', 'V2', 'V3'], rotSel: 'V1' }, { id: 'v4', name: 'V4', grp: 'vazio' },
        { id: 'w3', name: 'CA' }, { id: 'w4', name: 'Torre' },
      ],
      daily: [
        { id: 'd1', name: 'Claustro' }, { id: 'd2', name: 'Extinção' }, { id: 'd3', name: 'Fornalha' }, { id: 'd4', name: 'Altar' }, { id: 'd5', name: 'Berkas' },
      ],
    },
    done: { weekly: { key: 0, map: {} }, daily: { key: 0, map: {} } },
    itemHide: {},                        // personagens ocultos na lista de Materiais
    items: {},                           // fragmentos: { [charId]: { arm: '5,86', acc: '' } }
    itemCfg: { arm: { per: 2, need: 40 }, acc: { per: 2, need: 40 } },
    rewards: { '2F': '2,4', '3F': '2,6' },   // recompensa por clique (prontos,soltos), somada em Unificado e Apocalipse
    floorBy: { vr: '3F', v4: '3F' },     // andar padrão de cada missão do Vazio (um clique na célula soma este andar)
    missionRewards: { vr: 'arm', v4: 'acc' },   // missão concluída → fragmento (V1-V3 = Unificado, V4 = Apocalipse)
    mlog: [],                            // histórico: [{ ts, id, f, add }], mais recente primeiro
    blacklist: [],                       // jogadores a evitar: [{ id, nick, why, note, n, ts }], mais recente primeiro
  });

  // ---------- Utilitários ----------
  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
  // Acessórios e joias têm faixas próprias (Dano de Ataque pelas Costas vai só até 2,50)
  function DEFREC(grp) {
    const rec = [{ k: 'Ataque', lo: 361, hi: 560, p: false }, { k: 'Recuperação de MP/AP', lo: 4.02, hi: 8, p: true }, { k: 'Ataque Especial', lo: 602, hi: 1000, p: false },
      { k: 'Acerto Crítico', lo: 1.61, hi: 3.6, p: true }, { k: 'Dano Crítico', lo: 16.08, hi: 32, p: true }, { k: 'Dano de Ataque pelas Costas', lo: 1.02, hi: 5, p: true }];
    if (grp === 'acessorio' || grp === 'joia') { rec[5].lo = 0.51; rec[5].hi = 2.5; }
    return rec;
  }
  // atributos fixos (não rolam): por espaço e nome do item; 'only' = o item só tem estes
  const fx = (k, v, p, u) => ({ k, v, p: !!p, u: u || '' });
  const CAOS_FX = { Caos: { only: true, list: [fx('Ataque', 490), fx('Ataque Especial', 833), fx('Acerto Crítico', 3.19, 1), fx('Dano Crítico', 28.42, 1)] } };
  const FIXED = {
    ring: { 'Promessa III': { only: true, list: [fx('Ataque', 690), fx('Ataque Especial', 805), fx('Acerto Crítico', 4.38, 1), fx('Dano Crítico', 30.8, 1)] } },
    title: { V1: { only: true, list: [fx('Acerto Crítico', 1, 1), fx('Dano Crítico', 10, 1), fx('Dano de Ataque pelas Costas', 16, 1), fx('Resistência a Contaminação', 5, 1)] }, V2: { only: true, list: [fx('Acerto Crítico', 1, 1), fx('Dano Crítico', 10, 1), fx('Recuperação de MP/AP', 5.5, 1), fx('Resistência a Contaminação', 5, 1)] },
      V3: { only: true, list: [fx('Acerto Crítico', 1, 1), fx('Dano Crítico', 10, 1), fx('Ataque Especial', 800), fx('Resistência a Contaminação', 5, 1)] },
      V4: { only: true, list: [fx('Acerto Crítico', 1, 1), fx('Dano Crítico', 10, 1), fx('Ataque', 560), fx('Resistência a Contaminação', 5, 1)] },
      Abissal: { only: true, list: [fx('Acerto Crítico', 1, 1), fx('Dano Crítico', 10, 1), fx('Dano de Ataque pelas Costas', 10, 1), fx('Recuperação de MP/AP', 2.5, 1), fx('Resistência a Contaminação', 5, 1)] } },
    necklace: { '*': { only: true, list: [fx('Dano Crítico', 2, 1), fx('Resistência a Contaminação', 1.5, 1)] } },
    anklet: { Apocalipse: { only: true, list: [fx('Acerto Crítico', 2.5, 1), fx('Resistência a Contaminação', 2, 1)] } },
    earring: CAOS_FX, piercing: CAOS_FX,
  };
  const fixOf = (sl, n) => { const m = FIXED[sl.id]; return m ? (m[n] || m['*'] || null) : null; };
  function DEFSLOTS() {
    const BV = ['Berkas', 'Vazio'];
    const L = (grp, arr) => arr.map(([id, name, opts]) => ({ id, name, grp, rec: grp === 'titulo' ? [] : DEFREC(grp), ...((opts || (['arma', 'armadura', 'acessorio'].includes(grp) ? BV : null)) ? { opts: opts || BV } : {}) }));
    const PIU = ['Piupiu', 'Enfraquecida', 'Completa', 'Perfeita', 'Caos'];
    return [].concat(L('arma', [['weapon', 'Arma']]),
      L('armadura', [['helmet', 'Elmo'], ['upper', 'Peitoral'], ['lower', 'Calça'], ['gloves', 'Luvas'], ['boots', 'Botas'], ['cape', 'Capa']]),
      L('acessorio', [['acc1', 'Diadema'], ['acc2', 'Máscara'], ['acc3', 'Asas'], ['acc4', 'Facas'], ['acc5', 'Escudos']]),
      L('titulo', [['title', 'Título', ['V1', 'V2', 'V3', 'V4', 'Abissal']]]),
      L('joia', [['ring', 'Anel', ['Piupiu', 'Esmaecido I', 'Forjado I', 'Brilhante I', 'Esmaecido II', 'Forjado II', 'Brilhante II', 'Esmaecido III', 'Forjado III', 'Brilhante III', 'Promessa III', 'Ciclo']],
        ['necklace', 'Colar', ['Chamas']], ['anklet', 'Tornozeleira', ['GP', 'Eternidade', 'Harmonia', 'Consolação', 'Escuridão', 'Apocalipse']],
        ['earring', 'Brinco', PIU], ['piercing', 'Piercing', PIU]]));
  }
  function num(x) { const n = +x; return Number.isFinite(n) ? Math.round(Math.max(-1e7, Math.min(1e7, n)) * 100) / 100 : 0; }
  function $(s, el = document) { return el.querySelector(s); }
  function $$(s, el = document) { return [...el.querySelectorAll(s)]; }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // ---------- Runas: dados e fórmulas (calculadora de runas do Grand Chase) ----------
  const RUNE_SHAPES = [
    { id: 'circle', name: 'Círculo', stats: ['Ataque'], pts: '<circle cx="24" cy="24" r="17"/>' },
    { id: 'triangle', name: 'Triângulo', stats: ['Ataque', 'Defesa', 'HP', 'Ataque Especial', 'Defesa Especial'], pts: '<path d="M24 6L43 40H5z"/>' },
    { id: 'rhombus', name: 'Losango', stats: ['Ataque', 'Defesa', 'HP', 'Recuperar HP', 'Recuperar MP', 'Resistência a Contaminação'], pts: '<path d="M24 4L43 24L24 44L5 24z"/>' },
    { id: 'pentagon', name: 'Pentágono', stats: ['Ataque', 'Defesa', 'HP', 'Crítico', 'Dano Crítico', 'Resistência a Contaminação'], pts: '<path d="M24 5L43 19L36 42H12L5 19z"/>' },
    { id: 'hexagon', name: 'Hexágono', stats: ['Defesa de Counter', 'Resistência a Dano Crítico', 'Resistência a Contaminação'], pts: '<path d="M24 4L41 14V34L24 44L7 34V14z"/>' },
  ];
  // [valor base como principal, valor base como secundário]
  const RUNE_BASE = {
    'Ataque': [1730, 554], 'Defesa': [1225, 392], 'HP': [930, 298], 'Ataque Especial': [1540, 493], 'Defesa Especial': [1030, 329.6],
    'Crítico': [6.5, 2.1], 'Dano Crítico': [50, 16], 'Defesa de Counter': [9, 2.9], 'Recuperar HP': [31.7, 10.2], 'Recuperar MP': [11, 3.6],
    'Ganho de GP': [0, 4], 'Lança Infernal': [0, 200], 'Resistência a Dano Crítico': [13, 4.2], 'Resistência a Contaminação': [13.8, 4.42],
  };
  const RUNE_SEC = Object.keys(RUNE_BASE);   // lista de secundários (sem a propriedade principal escolhida)
  const RUNE_INT = ['Ataque', 'Defesa', 'HP', 'Ataque Especial', 'Defesa Especial', 'Lança Infernal'];   // os demais são %
  const RUNE_RARITY = ['Normal', 'Raro', 'Épico', 'Lendário'];
  const RUNE_MULT = [   // [raridade][tier T1..T5]
    [0.15, 0.26, 0.37, 0.48, 0.59], [0.21, 0.32, 0.43, 0.54, 0.65], [0.27, 0.38, 0.49, 0.60, 0.71], [0.33, 0.44, 0.55, 0.66, 0.77]];
  const RUNE_MULT2 = [0.33, 0.44, 0.55, 0.66, 0.77];
  const RUNE_E1 = [1.000, 1.026, 1.052, 1.078, 1.104, 1.130, 1.156, 1.182, 1.208, 1.234, 1.300];
  const RUNE_E2 = [1.000, 1.150, 1.300];
  const RUNE_STONES = [   // pedras sombrias de +N para +N+1 (N = 0..9), por tier
    [10, 11, 31, 61, 100, 149, 208, 277, 355, 444], [19, 22, 60, 118, 194, 290, 404, 538, 690, 862], [37, 43, 118, 229, 377, 563, 785, 1045, 1342, 1676],
    [72, 84, 228, 445, 733, 1094, 1527, 2032, 2609, 3258], [141, 164, 444, 865, 1425, 2126, 2968, 3949, 5071, 6333]];
  function cleanRune(x, sh) {
    if (!x || typeof x !== 'object') return null;
    const t = Number.isInteger(+x.t) && x.t !== null && x.t !== '' && +x.t >= 0 && +x.t <= 4 ? +x.t : null;
    const r = Number.isInteger(+x.r) && x.r !== null && x.r !== '' && +x.r >= 0 && +x.r <= 3 ? +x.r : null;
    const p = sh.stats.includes(x.p) ? x.p : '';
    const e = clamp(Math.round(+x.e) || 0, 0, 10);
    const sc = p && x.s !== p && RUNE_SEC.includes(x.s) ? x.s : '';
    const e2 = clamp(Math.round(+x.e2) || 0, 0, 2);
    return t == null && r == null && !p && !sc ? null : { t, r, p, e, s: sc, e2 };
  }

  // ---------- Estado / persistência ----------
  const KEY = 'gcpanel.v1';
  const MLOG_MAX = 300;
  const cleanFrag = t => { t = String(t == null ? '' : t).replace(/\./g, ',').replace(/[^\d,]/g, ''); const i = t.indexOf(','); if (i >= 0) t = t.slice(0, i + 1) + t.slice(i + 1).replace(/,/g, ''); return t.slice(0, 12); };
  let S = load();
  let scope = 'weekly';
  let route = 'missoes';
  let colsOpen = false, pcolsOpen = null;   // pcolsOpen: painel (weekly|daily) com o menu de colunas aberto, no modo lado a lado

  function load() {
    const d = DEFAULTS();
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return d;
      return merge(d, JSON.parse(raw));
    } catch (e) { return d; }
  }
  // quantidade de fragmentos: "5,86" = 5 prontos + 86 fragmentos soltos
  function fragCalc(t, cfg) {
    const [a, b] = String(t || '').split(','); const whole = +a || 0, loose = +b || 0;
    const made = Math.floor(loose / cfg.per), total = whole + made;
    return { whole, loose, made, total, full: Math.floor(total / cfg.need), rest: total % cfg.need, empty: !t };
  }
  function merge(d, s) {
    if (!s || typeof s !== 'object') return d;
    d.theme = ['aurora', 'noite', 'floresta'].includes(s.theme) ? s.theme : d.theme;
    if (s.reset) {
      const r = s.reset, hr = r.hour ?? r.dailyHour;
      if (hr != null && Number.isFinite(+hr)) d.reset.hour = clamp(Math.round(+hr), 0, 23);
      if (r.minute != null && Number.isFinite(+r.minute)) d.reset.minute = clamp(Math.round(+r.minute), 0, 59);
      if (r.weekDay != null && Number.isFinite(+r.weekDay)) d.reset.weekDay = clamp(Math.round(+r.weekDay), 0, 6);
      if (r.tz === 'local') d.reset.tz = 'local';
      else if (r.tz != null && r.tz !== '' && Number.isFinite(+r.tz)) d.reset.tz = clamp(Math.round(+r.tz), -720, 840);
    }
    const legacy = [];
    if (s.chars) for (const id in d.chars) if (s.chars[id]) {
      d.chars[id].on = s.chars[id].on !== false;
      d.chars[id].level = clamp(Math.round(+s.chars[id].level) || 90, 1, 90);
      d.chars[id].awk = clamp(Math.round(+s.chars[id].awk) || 0, 0, 2);
      const ch = s.chars[id];
      if (ch.cls != null && Number.isFinite(+ch.cls)) d.chars[id].cls = clamp(Math.round(+ch.cls), 0, lastCls(id));
      if (ch.gear && typeof ch.gear === 'object') for (const k in ch.gear) {
        const g = ch.gear[k]; if (!g || typeof g !== 'object') continue;
        const n = String(g.n || '').slice(0, 40), l = clamp(Math.round(+g.l) || 0, 0, 18);
        const v = {};
        if (g.v && typeof g.v === 'object') for (const kk in g.v) { const x = num(g.v[kk]); if (x) v[String(kk).slice(0, 32)] = x; }
        if (Array.isArray(g.a)) for (const x of g.a.slice(0, 12)) if (x && x.k) {   // formato antigo: lista com valor e faixa
          legacy.push([k, x]); const vv = num(x.v); if (vv) v[String(x.k).slice(0, 32)] = vv;
        }
        if (n || l || Object.keys(v).length) d.chars[id].gear[k] = { n, l, v };
      }
      if (ch.runes && typeof ch.runes === 'object') for (const sh of RUNE_SHAPES) { const c = cleanRune(ch.runes[sh.id], sh); if (c) d.chars[id].runes[sh.id] = c; }
      d.chars[id].note = String(ch.note || '').slice(0, 600);
      if (ch.hideAttr && typeof ch.hideAttr === 'object') for (const k in ch.hideAttr) if (ch.hideAttr[k]) d.chars[id].hideAttr[String(k).slice(0, 32)] = true;
    }
    if (Array.isArray(s.slots)) for (const x of s.slots) {
      const sl = x && d.slots.find(q => q.id === String(x.id)); if (!sl) continue;
      if (typeof x.ic === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(x.ic) && x.ic.length < 60000) sl.ic = x.ic;
      if ((+s.v || 1) >= 6) {
        if (x.name && !/^(Acess\. \d|Ombreira)$/.test(String(x.name))) sl.name = String(x.name).slice(0, 24);
        if (Array.isArray(x.rec)) sl.rec = x.rec.slice(0, 12).filter(r => r && r.k).map(r => ({ k: String(r.k).slice(0, 32), lo: num(r.lo), hi: num(r.hi), p: !!r.p }));
      }
    }
    for (const id in d.chars) for (const k in d.chars[id].gear) {
      const sl = d.slots.find(q => q.id === k);
      if (sl && (sl.grp === 'acessorio' || sl.grp === 'joia')) d.chars[id].gear[k].l = 0;
      if (sl && sl.opts && !sl.opts.includes(d.chars[id].gear[k].n)) d.chars[id].gear[k].n = '';
    }
    for (const [sid, x] of legacy) {   // atributos do formato antigo que não estão na lista recomendada do espaço passam a fazer parte dela
      const sl = d.slots.find(q => q.id === sid), k = String(x.k).slice(0, 32);
      if (sl && num(x.v) && sl.rec.length < 12 && !sl.rec.some(r => r.k === k)) sl.rec.push({ k, lo: num(x.lo), hi: num(x.hi), p: !!x.p });
    }
    d.charView = s.charView === 'mapa' ? 'mapa' : 'cards';
    if (s.paneHide && typeof s.paneHide === 'object' && !(s.paneHide.weekly && s.paneHide.daily)) for (const k of ['weekly', 'daily']) if (s.paneHide[k]) d.paneHide[k] = true;
    if (s.eqItems && typeof s.eqItems === 'object') for (const sl of d.slots) if (s.eqItems[sl.id]) d.eqItems[sl.id] = true;
    if (s.eqHide && typeof s.eqHide === 'object') for (const sl of d.slots) if (s.eqHide[sl.grp]) d.eqItems[sl.id] = true;   // migração: categorias ocultas → itens ocultos
    if (d.slots.every(sl => d.eqItems[sl.id])) d.eqItems = {};
    for (const g of ['armadura', 'arma', 'acessorio', 'titulo', 'joia']) { const l = d.slots.filter(x => x.grp === g); if (l.length && l.every(x => d.eqItems[x.id])) d.eqHide[g] = true; }
    const cleanOrder = arr => { const seen = new Set(), o = []; for (const id of arr) if (d.chars[id] && !seen.has(id)) { seen.add(id); o.push(id); } return o.concat(CHARS.map(c => c.id).filter(id => !seen.has(id))); };
    if (Array.isArray(s.order)) d.order = cleanOrder(s.order);
    if (Array.isArray(s.defaultOrder)) d.defaultOrder = cleanOrder(s.defaultOrder);
    d.rotSeen = +s.rotSeen || 0;
    if (s.hidden && typeof s.hidden === 'object') for (const k in s.hidden) if (s.hidden[k] && k !== 'awk') d.hidden[k] = true;
    for (const sc of ['weekly', 'daily']) {
      if (Array.isArray(s.tasks?.[sc])) d.tasks[sc] = s.tasks[sc].filter(t => t && t.id && t.name).map(t => ({ id: String(t.id), name: String(t.name), ...(t.grp ? { grp: String(t.grp) } : {}), ...(t.rot ? { rot: true } : {}), ...(t.active === false ? { active: false } : {}), ...(Array.isArray(t.rotOpts) && t.rotOpts.length ? { rotOpts: t.rotOpts.map(String), rotSel: String(t.rotSel || t.rotOpts[0]) } : {}) }));
      // migração v1→v2: lista semanal ainda com os nomes em inglês de fábrica → nomes em português (mantém w3/w4)
      if (sc === 'weekly' && (+s.v || 1) < 2 && d.tasks.weekly.map(t => t.name).join('|') === "Void Invasion|Void Apocalypse|Abyssal Path|Wizard's Lab")
        d.tasks.weekly = DEFAULTS().tasks.weekly;
      if (s.rewards && typeof s.rewards === 'object') for (const f of ['2F', '3F']) { const t = cleanFrag(s.rewards[f]); if (t) d.rewards[f] = t; }
      if (s.floorBy && typeof s.floorBy === 'object') for (const tid in s.floorBy) if (/^[\w-]{1,24}$/.test(tid) && (s.floorBy[tid] === '2F' || s.floorBy[tid] === '3F')) d.floorBy[tid] = s.floorBy[tid];
      if (s.missionRewards && typeof s.missionRewards === 'object') { d.missionRewards = {}; for (const tid in s.missionRewards) { const v = String(s.missionRewards[tid]).split(':')[0]; if (/^[\w-]{1,24}$/.test(tid) && (v === 'arm' || v === 'acc' || v === '')) d.missionRewards[tid] = v; } }
      if (Array.isArray(s.blacklist)) d.blacklist = s.blacklist.filter(e => e && typeof e.nick === 'string' && e.nick.trim()).slice(0, BL_MAX).map((e, i) => ({
        id: String(e.id || 'b' + i).slice(0, 24), nick: e.nick.trim().slice(0, 32), why: BL_WHY[e.why] ? e.why : 'ausente', note: String(e.note || '').slice(0, 120), n: clamp(Math.round(+e.n) || 1, 1, 999), ts: Number.isFinite(+e.ts) ? +e.ts : 0 }));
      if (Array.isArray(s.mlog)) d.mlog = s.mlog.filter(e => e && d.chars[e.id] && (e.f === '2F' || e.f === '3F') && Number.isFinite(+e.ts)).slice(0, MLOG_MAX).map(e => ({ ts: +e.ts, id: e.id, f: e.f, k: e.k === 'arm' || e.k === 'acc' ? e.k : 'both', add: cleanFrag(e.add) || '0,0', ref: typeof e.ref === 'string' ? e.ref.slice(0, 60) : undefined, per: e.per != null && Number.isFinite(+e.per) ? +e.per : undefined }));
      if (s.items && typeof s.items === 'object') for (const id in d.chars) if (s.items[id]) for (const k of ['arm', 'acc']) { const t = cleanFrag(s.items[id][k]); if (t) (d.items[id] = d.items[id] || {})[k] = t; }
      if (s.itemHide && typeof s.itemHide === 'object') for (const id in d.chars) if (s.itemHide[id]) d.itemHide[id] = true;
      if (s.itemCfg) for (const k of ['arm', 'acc']) if (s.itemCfg[k]) { d.itemCfg[k].per = clamp(Math.round(+s.itemCfg[k].per) || 2, 1, 999); d.itemCfg[k].need = clamp(Math.round(+s.itemCfg[k].need) || 40, 1, 9999); }
      if (s.done?.[sc]) d.done[sc] = { key: +s.done[sc].key || 0, map: s.done[sc].map || {} };
    }
    if ((+s.v || 1) < 3) {   // v2→v3: nomes curtos, Vazio rotativo e diárias novas
      for (const t of d.tasks.weekly) {
        if (t.name === 'Caminho Abissal') t.name = 'CA';
        if (t.name === 'Torre das Ilusões') t.name = 'Torre';
        if (/^v[1-4]$/.test(t.id) && /^V[1-4]$/.test(t.name)) { t.grp = 'vazio'; if (t.id !== 'v4') t.rot = true; }
      }
      if (d.tasks.daily.map(t => t.name).join('|') === 'Missões diárias|Dungeon diária|Check-in') {
        d.tasks.daily = DEFAULTS().tasks.daily; d.done.daily = { key: 0, map: {} };
      }
    }
    // v3→v4: V1/V2/V3 viram uma única coluna "V rot." (guarda qual delas vale na semana); V4 continua fixa
    const rots = d.tasks.weekly.filter(t => t.rot && /^v[1-3]$/.test(t.id));
    if (rots.length) {
      const sel = rots.find(t => t.active !== false) || rots[0], at = d.tasks.weekly.indexOf(rots[0]);
      const wd = d.done.weekly.map, carry = wd[sel.id];
      d.tasks.weekly = d.tasks.weekly.filter(t => !rots.includes(t));
      d.tasks.weekly.splice(at, 0, { id: 'vr', name: 'V rot.', grp: 'vazio', rotOpts: ['V1', 'V2', 'V3'], rotSel: sel.name });
      if (carry) wd.vr = carry;
      for (const t of rots) { delete wd[t.id]; delete d.hidden[t.id]; }
    }
    // v6→v7: nova missão diária "Berkas"
    if ((+s.v || 1) < 7 && !d.tasks.daily.some(t => /^berkas$/i.test(t.name))) d.tasks.daily.push({ id: d.tasks.daily.some(t => t.id === 'd5') ? 'd5b' : 'd5', name: 'Berkas' });
    return d;
  }
  function save(silent) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* sem armazenamento: segue em memória */ } if (!silent && window.Cloud) window.Cloud.touch(); }
  // usado pela sincronização (cloud.js) para trocar os dados quando chegam da nuvem
  window.GCApp = { set(data, ts) {
    S = merge(DEFAULTS(), data); ensurePeriods();
    try { localStorage.setItem(KEY, JSON.stringify(S)); localStorage.setItem('gcpanel.ts', String(ts)); } catch (e) { /* idem */ }
    document.documentElement.dataset.theme = S.theme; renderShell(); renderView();
  } };

  // ---------- Períodos de reset ----------
  // O reset acontece no "relógio do servidor": hora/minuto/dia da semana configurados, no fuso escolhido.
  const DAY_MS = 864e5;
  const tzOffset = now => (S.reset.tz === 'local' ? -now.getTimezoneOffset() : +S.reset.tz); // minutos a leste do UTC
  function periodStart(sc, now = new Date()) {
    const r = S.reset, off = tzOffset(now);
    const w = new Date(now.getTime() + off * 60000);          // relógio do servidor (ler com getUTC*)
    let d = Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate(), r.hour, r.minute);
    if (sc === 'daily') { if (d > w.getTime()) d -= DAY_MS; }
    else { d -= ((w.getUTCDay() - r.weekDay + 7) % 7) * DAY_MS; if (d > w.getTime()) d -= 7 * DAY_MS; }
    return new Date(d - off * 60000);
  }
  function nextReset(sc) {
    const st = periodStart(sc);
    return periodStart(sc, new Date(st.getTime() + (sc === 'daily' ? 1.5 : 7.5) * DAY_MS));
  }
  function ensurePeriods() {
    let changed = false;
    if (!S.rotSeen) { S.rotSeen = periodStart('weekly').getTime(); changed = true; }
    for (const sc of ['weekly', 'daily']) {
      const key = periodStart(sc).getTime();
      if (S.done[sc].key !== key) { S.done[sc] = { key, map: {} }; changed = true; }
    }
    if (changed) save(true);   // derivado do relógio: igual em todos os aparelhos, não precisa ir para a nuvem
    return changed;
  }
  function fmtRemaining(ms) {
    const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mi = m % 60;
    return d ? `${d}d ${h}h` : h ? `${h}h ${mi}min` : `${mi}min`;
  }
  const fmtWhen = d => d.toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace('.,', ',');

  // ---------- Consultas ----------
  const BYID = Object.fromEntries(CHARS.map(c => [c.id, c]));
  const activeChars = () => S.order.map(id => BYID[id]).filter(c => S.chars[c.id].on);
  const AWK = ['—', 'D1', 'D2'];
  const isHidden = k => !!S.hidden[k];
  const isDone = (sc, tid, cid) => (S.done[sc].map[tid] || []).includes(cid);
  function setDone(sc, tid, cid, v) {
    const a = new Set(S.done[sc].map[tid] || []);
    const had = a.has(cid);
    v ? a.add(cid) : a.delete(cid);
    S.done[sc].map[tid] = [...a];
    if (had && !v) refundRuns(sc, tid, cid);   // desmarcar devolve os itens recebidos neste período
  }
  // missões do Vazio (V rot. / V4): cada execução entrega fragmentos em Materiais conforme o andar feito (2F ou 3F)
  const rewardRuns = (sc, tid, cid) => S.mlog.filter(e => e.ref === `${sc}:${tid}:${cid}` && e.per === S.done[sc].key);
  // "concluído" de verdade: missão comum = marcada; missão com recompensa (V rot., V4) = marcada sem itens ou com 2+ execuções
  const isComplete = (sc, tid, cid) => isDone(sc, tid, cid) && (!S.missionRewards[tid] || rewardRuns(sc, tid, cid).length !== 1);
  const rewardLabel = tid => { const c = ITEM_COLS.find(c => c.k === S.missionRewards[tid]); return c ? c.short : ''; };
  const curFloor = tid => S.floorBy[tid] === '2F' ? '2F' : '3F';
  function grantRun(sc, tid, cid, f) {
    const k = S.missionRewards[tid]; if (!k || !BYID[cid] || !S.rewards[f]) return;
    const [aw, al] = splitFrag(S.rewards[f]), [w, l] = splitFrag((S.items[cid] || {})[k]);
    (S.items[cid] = S.items[cid] || {})[k] = fragStr(w + aw, l + al);
    S.mlog.unshift({ ts: Math.max(Date.now(), (S.mlog[0]?.ts || 0) + 1), id: cid, f, k, add: S.rewards[f], ref: `${sc}:${tid}:${cid}`, per: S.done[sc].key }); S.mlog.length = Math.min(S.mlog.length, MLOG_MAX);
  }
  function refundRuns(sc, tid, cid) {
    const runs = rewardRuns(sc, tid, cid); if (!runs.length) return;
    let n = 0; for (const r of runs) if (undoReward(r.ts)) n++;
    if (n) toast(`${BYID[cid].name}: ${n > 1 ? n + ' recompensas devolvidas' : 'recompensa devolvida'} (${rewardLabel(tid)})`);
  }
  // botões 2F / 3F dentro da própria célula: 2F e 3F registram a missão (ou mais uma repetição); ↶ devolve a última
  function rwAction(sc, tid, cid, a, f) {
    const name = BYID[cid].name, lbl = rewardLabel(tid), done = isDone(sc, tid, cid);
    const snap = [JSON.stringify(S.done[sc].map), JSON.stringify([S.items, S.mlog])];
    let msg = '';
    if (a === 'u') {
      const all = rewardRuns(sc, tid, cid), r = f ? all.filter(x => x.f === f) : all;
      if (f && !r.length && all.length) return toast(`${name}: nenhum ${f} para desfazer.`);
      if (!r.length && !done) return;
      if (r.length) { if (!undoReward(r[0].ts)) return toast('Não deu para devolver: os fragmentos já foram usados ou editados.'); msg = `${name}: ${r[0].f} devolvido`; if (all.length === 1) setDone(sc, tid, cid, false); }
      else { setDone(sc, tid, cid, false); msg = `${name}: desmarcado`; }
    } else {
      if (!done) for (const r of rewardRuns(sc, tid, cid)) { delete r.ref; delete r.per; }   // marcações limpas antes: os itens antigos ficam só no histórico
      setDone(sc, tid, cid, true); grantRun(sc, tid, cid, f); const n = rewardRuns(sc, tid, cid).length; msg = `${name}: ${f} · +${S.rewards[f]} ${lbl} em Materiais${n > 1 ? ' · ' + n + '×' : ''}`; }
    save(); renderTable();
    toast(msg, () => { S.done[sc].map = JSON.parse(snap[0]); [S.items, S.mlog] = JSON.parse(snap[1]); save(); renderTable(); });
  }
  // menu de contexto (botão direito / segurar): outro andar só desta vez, desfazer a última, desmarcar
  let rwPop = null;
  const closeRwPop = () => { document.getElementById('rwpop')?.remove(); rwPop = null; };
  function openColPop(th, x, y) {
    closeRwPop();
    const sc = scOf(th), tid = th.dataset.task, lbl = rewardLabel(tid), any = activeChars().some(c => isDone(sc, tid, c.id));
    const el = document.createElement('div'); el.id = 'rwpop'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'Coluna inteira');
    el.innerHTML = '<div class="rwh">Quem ainda não fez</div>' + ['2F', '3F'].map(f => `<button type="button" role="menuitem" data-rwa="all:${f}"><b class="${f === '2F' ? 'f2' : 'f3'}">+${f}</b><span>${esc(S.rewards[f])} ${lbl}</span></button>`).join('')
      + '<hr><button type="button" role="menuitem" data-rwa="mark:" title="Marca como concluída sem somar itens em Materiais"><b class="f0">✓</b><span>Só marcar, sem itens</span></button>'
      + (any ? '<button type="button" role="menuitem" class="rwo" data-rwa="clr:">Desmarcar todos</button>' : '');
    document.body.appendChild(el);
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'; el.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
    rwPop = { sc, tid, col: true }; el.querySelector('button').focus();
  }
  // marca como concluída para quem ainda não fez, sem mexer nos itens de Materiais
  function markColumn(sc, tid) {
    const t = S.tasks[sc].find(x => x.id === tid), who = activeChars().filter(c => !isDone(sc, tid, c.id));
    if (!who.length) return toast('Todos já estão marcados neste período.');
    askDialog({ title: `Só marcar «${tname(t)}»?`, text: `${who.length} ${who.length === 1 ? 'personagem' : 'personagens'} ${who.length === 1 ? 'será marcado' : 'serão marcados'} como concluído, sem somar itens em Materiais.`, ok: 'Marcar sem itens' })
      .then(ok => { if (ok) withUndo(`${tname(t)}: ${who.length} marcados sem itens`, () => who.forEach(c => setDone(sc, tid, c.id, true)), sc); });
  }
  function unmarkColumn(sc, tid) {
    const t = S.tasks[sc].find(x => x.id === tid), all = activeChars();
    askDialog({ title: `Desmarcar «${tname(t)}»?`, text: `Isso desmarca a missão de todos os personagens e devolve os itens somados por ela em Materiais.\n\nVocê poderá desfazer logo em seguida.`, ok: 'Desmarcar todos', danger: true })
      .then(ok => { if (ok) withUndo(`${tname(t)}: coluna desmarcada`, () => all.forEach(c => setDone(sc, tid, c.id, false)), sc); });
  }
  function openRwPop(cell, x, y) {
    closeRwPop();
    const sc = scOf(cell), tid = cell.dataset.t, cid = cell.dataset.c, lbl = rewardLabel(tid), done = isDone(sc, tid, cid), n = rewardRuns(sc, tid, cid).length;
    const el = document.createElement('div'); el.id = 'rwpop'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'Opções da missão');
    el.innerHTML = ['2F', '3F'].map(f => `<button type="button" role="menuitem" data-rwa="go:${f}"><b class="${f === '2F' ? 'f2' : 'f3'}">+${f}</b><span>${esc(S.rewards[f])} ${lbl}</span></button>`).join('')
      + (done ? `<hr><button type="button" role="menuitem" class="rwo" data-rwa="u:">${n ? '↶ Desfazer a última' : '↶ Desmarcar'}</button>` : '');
    document.body.appendChild(el);
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'; el.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
    rwPop = { sc, tid, cid }; el.querySelector('button').focus();
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#rwpop [data-rwa]'); if (!b || !rwPop) return; const { sc, tid, cid, col } = rwPop, [a, f] = b.dataset.rwa.split(':'); closeRwPop(); if (col) { if (a === 'all') bulkReward(sc, tid, f); else if (a === 'mark') markColumn(sc, tid); else unmarkColumn(sc, tid); return; } rwAction(sc, tid, cid, a, f); });
  document.addEventListener('mousedown', e => { if (rwPop && !e.target.closest('#rwpop')) closeRwPop(); });
  document.addEventListener('keydown', e => { if (rwPop && e.key === 'Escape') { closeRwPop(); e.stopPropagation(); } }, true);
  addEventListener('resize', closeRwPop);
  document.addEventListener('contextmenu', e => { const c = e.target.closest && e.target.closest('[data-rc]'); if (c && route === 'missoes') { e.preventDefault(); rwAction(scOf(c), c.dataset.t, c.dataset.c, 'u', c.dataset.f); } });
  // toque: segurar desfaz uma execução do andar (como o botão direito)
  let lpT = 0, lpFired = false;
  document.addEventListener('pointerdown', e => { const c = e.pointerType === 'touch' && e.target.closest && e.target.closest('[data-rc]'); if (!c) return; lpFired = false; clearTimeout(lpT); lpT = setTimeout(() => { lpFired = true; rwAction(scOf(c), c.dataset.t, c.dataset.c, 'u', c.dataset.f); }, 500); });
  ['pointerup', 'pointercancel', 'pointermove'].forEach(ev => document.addEventListener(ev, () => clearTimeout(lpT)));
  // soma o andar padrão para quem ainda não fez a missão neste período
  async function bulkReward(sc, tid, f) {
    const lbl = rewardLabel(tid), t = S.tasks[sc].find(x => x.id === tid);
    const who = activeChars().filter(c => !isDone(sc, tid, c.id));
    if (!who.length) return toast('Todos já fizeram esta missão neste período.');
    const ok = await askDialog({ title: `Somar ${f} para quem ainda não fez?`, text: `${who.length} ${who.length === 1 ? 'personagem' : 'personagens'} ainda não ${who.length === 1 ? 'fez' : 'fizeram'} ${tname(t)}. Cada um recebe +${S.rewards[f]} ${lbl} em Materiais.`, ok: `Somar ${f}` });
    if (!ok) return;
    const snap = [JSON.stringify(S.done[sc].map), JSON.stringify([S.items, S.mlog])];
    for (const c of who) { for (const r of rewardRuns(sc, tid, c.id)) { delete r.ref; delete r.per; } setDone(sc, tid, c.id, true); grantRun(sc, tid, c.id, f); }
    save(); renderTable();
    toast(`${tname(t)}: ${f} somado em ${who.length} ${who.length === 1 ? 'personagem' : 'personagens'}`, () => { S.done[sc].map = JSON.parse(snap[0]); [S.items, S.mlog] = JSON.parse(snap[1]); save(); renderTable(); });
  }
  const portrait = id => (window.PORTRAITS || {})[id];
  function avatar(c, cls = '') {
    const p = portrait(c.id);
    return p ? `<img src="${p}" alt="" ${cls ? `class="${cls}"` : ''}>` : `<span class="ph">${esc(c.name[0])}</span>`;
  }

  // ---------- Ícones ----------
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const GRIP = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/><circle cx="9" cy="12" r="1.8"/><circle cx="15" cy="12" r="1.8"/><circle cx="9" cy="18" r="1.8"/><circle cx="15" cy="18" r="1.8"/></svg>';
  const XICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>';

  // ---------- Shell ----------
  function renderShell() {
    document.documentElement.dataset.theme = S.theme;
    $('#nav').innerHTML = MODULES.map(m => `
      <button class="nav" data-route="${m.id}" ${m.id === route ? 'aria-current="page"' : ''}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${m.icon}</svg>
        ${m.label}${m.ready ? '' : '<span class="tag">em breve</span>'}
      </button>`).join('');
  }

  const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.6 10.6 0 0112 20C5 20 1 12 1 12a18.5 18.5 0 015.1-5.9M9.9 4.2A10 10 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.2 3.2M14.1 14.1a3 3 0 11-4.2-4.2M1 1l22 22"/></svg>';

  const ITEM_COLS = [{ k: 'arm', label: 'Fragmento do Vazio Unificado', short: 'Unificado' }, { k: 'acc', label: 'Fragmento do Vazio Apocalipse', short: 'Apocalipse' }];
  function fragResult(r, cfg) {
    if (r.empty) return '';
    return `<b>${r.full}</b><i>+</i>${r.rest}`;
  }
  function fragTitle(r, cfg) {
    return r.empty ? '' : `${r.full} completa${r.full === 1 ? '' : 's'} + ${r.rest}/${cfg.need} fragmentos (${r.whole} prontos + ${r.made} dos ${r.loose} soltos = ${r.total})`;
  }
  function itemsTotals() {
    return ITEM_COLS.map(c => {
      const cfg = S.itemCfg[c.k];
      const tot = S.order.reduce((a, id) => a + fragCalc((S.items[id] || {})[c.k], cfg).total, 0);
      return { k: c.k, full: Math.floor(tot / cfg.need), rest: tot % cfg.need, tot, pct: (tot % cfg.need) / cfg.need };
    });
  }
  // filtros inteligentes (só em memória): escopo do item, filtro e ordenação
  const IV = { sc: 'all', f: 'all', sort: 'ordem', menu: false, target: '' };
  const IFILT = [
    { id: 'all', label: 'Todos', tip: 'Todos os personagens' },
    { id: 'forge', label: 'Pode forjar', tip: 'Tem fragmentos para ao menos 1 peça completa' },
  ];
  const ISORT = [['ordem', 'Ordem do painel'], ['full', 'Mais peças completas'], ['near', 'Mais perto de completar'], ['tot', 'Mais fragmentos']];
  const iCols = () => (IV.sc === 'all' ? ITEM_COLS : ITEM_COLS.filter(c => c.k === IV.sc));
  function itemMetrics(id) {
    const rs = iCols().map(c => fragCalc((S.items[id] || {})[c.k], S.itemCfg[c.k]));
    const need = iCols().map(c => S.itemCfg[c.k].need);
    return {
      full: rs.reduce((a, r) => a + r.full, 0), tot: rs.reduce((a, r) => a + r.total, 0),
      near: Math.max(...rs.map((r, i) => r.rest / need[i])), nearOnly: rs.some((r, i) => r.full === 0 && r.rest / need[i] >= 0.75),
    };
  }
  const iMatch = (id, f) => { const m = itemMetrics(id); return f === 'all' || (f === 'forge' && m.full > 0) || (f === 'near' && m.nearOnly) || (f === 'stock' && m.tot > 0) || (f === 'none' && m.tot === 0); };
  const iVisible = () => S.order.filter(id => !S.itemHide[id]);
  function updItemsTot() {
    for (const t of itemsTotals()) {
      const el = $('#itot-' + t.k); if (!el) continue;
      el.innerHTML = `<b>${t.full}</b> <span>completa${t.full === 1 ? '' : 's'}</span> <i>+</i> <b>${t.rest}</b>`;
      $('#ibar-' + t.k).style.width = Math.round(t.pct * 100) + '%';
      $('#itt-' + t.k).textContent = t.tot + ' no total';
    }
    for (const f of IFILT) { const el = $('#ifc-' + f.id); if (el) el.textContent = S.order.filter(id => iMatch(id, f.id)).length; }
  }
  const HAMMER = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4l6 6-3 3-6-6zM12 8L4 16l4 4 8-8"/></svg>';
  function cellRes(r, cfg) {
    const pct = Math.round((r.rest / cfg.need) * 100);
    return `<span class="ipt">${r.empty ? '<span class="i0">—</span>' : `${r.full ? `<span class="ifull" title="${r.full} peça${r.full === 1 ? '' : 's'} completa${r.full === 1 ? '' : 's'} para forjar">${r.full}×</span>` : ''}<b>${r.rest}</b><small>/${cfg.need}</small>`}</span><span class="ipb${pct >= 75 && !r.full ? ' near' : ''}"><i style="width:${r.empty ? 0 : pct}%"></i></span>`;
  }
  function refreshCell(id, k) {
    const cfg = S.itemCfg[k], r = fragCalc((S.items[id] || {})[k], cfg), el = $('#fr-' + id + '-' + k), fb = $('#fb-' + id + '-' + k);
    if (!el) return;
    el.innerHTML = cellRes(r, cfg); el.title = fragTitle(r, cfg); el.classList.toggle('can', r.full > 0);
    fb.disabled = r.full < 1; fb.title = r.full ? `Forjar 1 (consome ${cfg.need}) · ${r.full} disponíve${r.full === 1 ? 'l' : 'is'}` : 'Sem peça completa para forjar';
  }
  // uma linha de UMA tabela (Unificado e Apocalipse ficam em tabelas separadas)
  const itemRowHTML = k => id => {
    const c = BYID[id];
    return `<div class="trow${(S.items[id] && Object.keys(S.items[id]).length) ? ' has' : ''}"><span class="ich">${avatar(c)}<b>${esc(c.name)}</b></span>${ITEM_COLS.filter(col => col.k === k).map(col => {
      const t = (S.items[id] || {})[col.k] || '', cfg = S.itemCfg[col.k], r = fragCalc(t, cfg);
      return `<div class="icell"><input class="fin" type="text" inputmode="decimal" autocomplete="off" placeholder="0,0" data-ch="${id}" data-k="${col.k}" value="${esc(t)}" aria-label="${col.label} de ${esc(c.name)}"><span class="ipg${r.full > 0 ? ' can' : ''}" id="fr-${id}-${col.k}" title="${esc(fragTitle(r, cfg))}">${cellRes(r, cfg)}</span><button type="button" class="ifg" id="fb-${id}-${col.k}" data-forge="${id}.${col.k}" ${r.full > 0 ? '' : 'disabled'} title="${r.full ? `Forjar 1 (consome ${cfg.need}) · ${r.full} disponíve${r.full === 1 ? 'l' : 'is'}` : 'Sem peça completa para forjar'}" aria-label="Forjar ${col.label}">${HAMMER}</button></div>`;
    }).join('')}</div>`;
  };
  const itemTableHTML = (col, ids, ic) => `<div class="card fill itcard" data-itab="${col.k}"><div class="ttab" id="igrid-${col.k}"><div class="trow thd"><span>Personagem</span><div class="ihc"><img src="${ic[col.k] || ''}" alt=""><span>${col.short}</span></div></div>${ids.length ? `<div class="tbody" style="--ir:${ids.length}">${ids.map(itemRowHTML(col.k)).join('')}</div>` : '<p class="iempty">Nenhum personagem neste filtro.</p>'}</div></div>`;
  function renderItems() {
    const ic = window.ITEMICONS || {}, ids = iVisible(), shown = ids.length;
    $('#view').innerHTML = `
      <div class="head ihead"><div><h1>Materiais</h1><p>Digite <b>prontos,soltos</b> (ex.: <b>5,86</b>) · resultado = total/peça (40/40 = 1 inteira) · Enter/↑↓ desce de personagem</p></div>
      </div>
      <div class="mtabs" role="tablist"><button role="tab" aria-selected="true">Vazio</button></div>
      <div class="ifb">
        <div class="colswrap"><button class="btn small" id="ipmBtn" data-ipm aria-haspopup="true" aria-expanded="${IV.menu}">Personagens <b>${shown}/${S.order.length}</b></button>
          <div class="colsmenu ipmenu${IV.menu ? ' open' : ''}" id="ipm" role="group" aria-label="Personagens na lista"><div class="mh">Personagens na lista <span class="ipact"><button data-ipall="1">Todos</button><button data-ipall="0">Nenhum</button></span></div><div class="ipgrid">${S.order.map(id => `<label class="ipk"><input type="checkbox" data-ipc="${id}" ${S.itemHide[id] ? '' : 'checked'}>${avatar(BYID[id])}<span>${esc(BYID[id].name)}</span></label>`).join('')}</div></div></div>
        <details class="irules"><summary>Regras</summary><div>${ITEM_COLS.map(c => { const cfg = S.itemCfg[c.k]; return `<label>${c.short}: peça = <input class="icfg" data-cfg="${c.k}.need" value="${cfg.need}" inputmode="numeric"> · <input class="icfg" data-cfg="${c.k}.per" value="${cfg.per}" inputmode="numeric"> soltos = 1</label>`; }).join('')}<label>Recompensa por clique em cada fragmento (prontos,soltos): ${['2F', '3F'].map(f => `${f} <input class="icfg" data-rwcfg="${f}" value="${esc(S.rewards[f])}" inputmode="decimal" aria-label="Recompensa ${f}">`).join(' · ')}</label>${S.tasks.weekly.filter(t => t.grp === 'vazio').map(t => `<label>Ao concluir <b>${esc(t.name)}</b> em Missões, entrega em: <select class=\"icfg msel\" data-mrw=\"${esc(t.id)}\" aria-label=\"Fragmento entregue ao concluir ${esc(t.name)}\"><option value=\"\">Nenhum</option>${ITEM_COLS.map(c => `<option value=\"${c.k}\"${S.missionRewards[t.id] === c.k ? ' selected' : ''}>${c.short}</option>`).join('')}</select></label>`).join('')}</div></details>
        <div class="rwd">
          <button class="btn small" data-rwhist title="Ver onde cada recompensa foi inserida">Histórico <b>${S.mlog.length}</b></button>
        </div>
      </div>
      <div class="idual">${ITEM_COLS.map(col => itemTableHTML(col, ids, ic)).join('')}</div>
      <div class="itoast" id="itoast" hidden></div>`;
    updItemsTot();
  }
  addEventListener('resize', () => { if (route === 'itens') renderItems(); });
  // recompensas das missões (2F / 3F): somam "prontos,soltos" nos dois fragmentos do personagem e ficam no histórico
  const splitFrag = t => { const [a, b] = String(t || '').split(','); return [+a || 0, +b || 0]; };
  const fragStr = (w, l) => (w || l) ? `${w},${l}` : '';
  function rewardToast(html) {
    const tt = $('#itoast'); if (!tt) return;
    tt.hidden = false; tt.innerHTML = html;
    clearTimeout(iToastT); iToastT = setTimeout(() => { const x = $('#itoast'); if (x) x.hidden = true; }, 9000);
  }
  // desfaz uma entrada do histórico: só se ainda houver esse saldo (por exemplo, não foi gasto numa forja)
  function undoReward(ts) {
    const i = S.mlog.findIndex(e => e.ts === ts); if (i < 0) return false;
    const e = S.mlog[i], [aw, al] = splitFrag(e.add), next = {}, cols = ITEM_COLS.filter(c => e.k === 'both' || c.k === e.k);
    for (const col of cols) { const [w, l] = splitFrag((S.items[e.id] || {})[col.k]); if (w < aw || l < al) { rewardToast('Não dá para desfazer: os fragmentos deste personagem já foram usados ou editados.'); return false; } next[col.k] = fragStr(w - aw, l - al); }
    for (const col of cols) { if (next[col.k]) (S.items[e.id] = S.items[e.id] || {})[col.k] = next[col.k]; else if (S.items[e.id]) delete S.items[e.id][col.k]; }
    S.mlog.splice(i, 1); save(); return true;
  }
  function histHTML() {
    if (!S.mlog.length) return '<p class="note">Nenhuma recompensa inserida ainda. Use os botões 2F e 3F.</p>';
    const fmt = ts => new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const by = {}; for (const e of S.mlog) { const [w, l] = splitFrag(e.add); const b = by[e.id] = by[e.id] || { n: 0, w: 0, l: 0 }; b.n++; b.w += w; b.l += l; }
    return `<div class="hsum">${Object.keys(by).map(id => `<span class="hchip">${esc(BYID[id].name)} <b>${by[id].n}×</b></span>`).join('')}</div>
      <table class="htab"><thead><tr><th>Quando</th><th>Personagem</th><th>Fragmento</th><th>Recompensa</th><th></th></tr></thead><tbody>${S.mlog.map(e => `<tr><td>${fmt(e.ts)}</td><td><span class="ich">${avatar(BYID[e.id])}<b>${esc(BYID[e.id].name)}</b></span></td><td>${e.k === 'both' ? 'Ambos' : ITEM_COLS.find(c => c.k === e.k).short}</td><td><b>${e.f}</b> <span class="hadd">+${esc(e.add)}</span>${e.ref ? ' <small class="hsrc" title="Entrou ao concluir a missão em Missões">missão</small>' : ''}</td><td><button class="btn small ghost" data-hundo="${e.ts}" title="Remove esta entrada e subtrai a recompensa">Desfazer</button></td></tr>`).join('')}</tbody></table>`;
  }
  function openHist() {
    let d = $('#hdlg');
    if (!d) { d = document.createElement('div'); d.className = 'modal-bg'; d.id = 'hdlg'; d.innerHTML = '<div class="cmodal omodal hmodal" role="dialog" aria-modal="true" aria-labelledby="htitle"><div class="ohd"><h3 class="otitle" id="htitle">Histórico de recompensas</h3><span class="sp" style="flex:1"></span><button class="btn small ghost" id="hClear">Limpar histórico</button><button class="xbtn" id="hClose" aria-label="Fechar histórico" title="Fechar (Esc)"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="obody" id="hBody"></div></div>'; document.body.appendChild(d); }
    $('#hBody').innerHTML = histHTML(); d.classList.add('open'); $('#hClose').focus();
  }
  const closeHist = () => { $('#hdlg')?.classList.remove('open'); if (route === 'itens') renderItems(); };
  document.addEventListener('click', async e => {
    const h = e.target.closest && e.target.closest('#hdlg');
    if (h) {
      if (e.target.closest('#hClose') || e.target === h) closeHist();
      else if (e.target.closest('#hClear')) { if (await askDialog({ title: 'Limpar o histórico?', text: 'Só o histórico é apagado; os fragmentos dos personagens não mudam.', ok: 'Limpar histórico', danger: true })) { S.mlog = []; save(); $('#hBody').innerHTML = histHTML(); } }
      else { const u = e.target.closest('[data-hundo]'); if (u && undoReward(+u.dataset.hundo)) { $('#hBody').innerHTML = histHTML(); } else if (u) { const m = document.createElement('p'); m.className = 'note hwarn'; m.textContent = 'Não dá para desfazer: os fragmentos deste personagem já foram usados ou editados.'; $('#hBody').prepend(m); setTimeout(() => m.remove(), 4000); } }
      return;
    }
    if (route !== 'itens') return;
    if (e.target.closest('[data-rwhist]')) openHist();
  });
  document.addEventListener('change', e => {
    if (route !== 'itens') return;
    if (e.target.dataset && e.target.dataset.mrw) { S.missionRewards[e.target.dataset.mrw] = e.target.value; save(); return; }
    const c = e.target.closest && e.target.closest('[data-rwcfg]');
    if (c) { const v = cleanFrag(c.value); if (v) { S.rewards[c.dataset.rwcfg] = v; save(); } renderItems(); }
  });
  // forjar: consome uma peça completa (need), primeiro dos prontos e depois dos soltos
  let lastForge = null, iToastT = 0;
  function forge(id, k) {
    const cfg = S.itemCfg[k], t = (S.items[id] || {})[k] || '', r = fragCalc(t, cfg);
    if (r.full < 1) return;
    let whole = r.whole, loose = r.loose, u = cfg.need; const tw = Math.min(whole, u); whole -= tw; u -= tw; loose -= u * cfg.per;
    const nt = whole || loose ? `${whole},${loose}` : '';
    lastForge = { id, k, prev: t };
    (S.items[id] = S.items[id] || {})[k] = nt; if (!nt) delete S.items[id][k];
    save(); renderItems();
    const tt = $('#itoast'); if (!tt) return;
    tt.hidden = false; tt.innerHTML = `Forjado <b>1 ${ITEM_COLS.find(c => c.k === k).label}</b> · ${esc(BYID[id].name)} <button type="button" data-undoforge>Desfazer</button>`;
    clearTimeout(iToastT); iToastT = setTimeout(() => { const x = $('#itoast'); if (x) x.hidden = true; }, 9000);
  }
  document.addEventListener('click', e => {
    if (route !== 'itens') return;
    const f = e.target.closest('[data-forge]'), u = e.target.closest('[data-undoforge]'), sc = e.target.closest('[data-isc]'), fl = e.target.closest('[data-if]');
    const pm = e.target.closest('[data-ipm]'), pa = e.target.closest('[data-ipall]');
    if (pm) { IV.menu = !IV.menu; $('#ipm').classList.toggle('open', IV.menu); pm.setAttribute('aria-expanded', String(IV.menu)); }
    else if (pa) { for (const id of S.order) { if (pa.dataset.ipall === '1') delete S.itemHide[id]; else S.itemHide[id] = true; } save(); renderItems(); }
    else if (IV.menu && !e.target.closest('.colswrap')) { IV.menu = false; $('#ipm').classList.remove('open'); $('#ipmBtn').setAttribute('aria-expanded', 'false'); }
    if (pm || pa) return;
    if (f) { const [id, k] = f.dataset.forge.split('.'); forge(id, k); }
    else if (u && lastForge) { const { id, k, prev } = lastForge; lastForge = null; (S.items[id] = S.items[id] || {})[k] = prev; if (!prev) delete S.items[id][k]; save(); renderItems(); }
    else if (sc) { IV.sc = sc.dataset.isc; renderItems(); }
    else if (fl) { IV.f = IV.f === fl.dataset.if && fl.dataset.if !== 'all' ? 'all' : fl.dataset.if; renderItems(); }
  });
  document.addEventListener('change', e => {
    const c = e.target.closest && e.target.closest('[data-ipc]');
    if (route === 'itens' && c) { if (c.checked) delete S.itemHide[c.dataset.ipc]; else S.itemHide[c.dataset.ipc] = true; save(); renderItems(); }
  });
  document.addEventListener('keydown', e => { if (route === 'itens' && IV.menu && e.key === 'Escape') { IV.menu = false; $('#ipm')?.classList.remove('open'); e.stopPropagation(); } }, true);
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (route !== 'itens' || !t.classList || !t.classList.contains('fin') || (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    const all = [...document.querySelectorAll('.fin[data-k="' + t.dataset.k + '"]')], i = all.indexOf(t) + (e.key === 'ArrowUp' ? -1 : 1);
    if (all[i]) { e.preventDefault(); all[i].focus(); }
  });
  document.addEventListener('change', e => { if (route === 'itens' && e.target.id === 'isort') { IV.sort = e.target.value; renderItems(); } });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.classList && t.classList.contains('fin')) {
      const v = cleanFrag(t.value); if (v !== t.value) t.value = v;
      const id = t.dataset.ch, k = t.dataset.k;
      (S.items[id] = S.items[id] || {})[k] = v; if (!v) delete S.items[id][k];
      save(); refreshCell(id, k); { const row = t.closest('.trow'); if (row) row.classList.toggle('has', !!(S.items[id] && Object.keys(S.items[id]).length)); } updItemsTot();
    }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.classList && t.classList.contains('icfg')) {
      const [k, f] = t.dataset.cfg.split('.'); S.itemCfg[k][f] = clamp(Math.round(+t.value) || S.itemCfg[k][f], 1, 9999); save(); renderItems();
    }
  });

  function renderView() {
    const m = MODULES.find(x => x.id === route) || MODULES[0];
    const v = $('#view');
    if (!m.ready) {
      v.innerHTML = `<div class="card soon"><h2>${m.label}</h2><p class="muted">${m.desc}</p><p class="muted">Este módulo ainda não existe — é o próximo passo do painel.</p></div>`;
      return;
    }
    if (route === 'itens') { renderItems(); requestAnimationFrame(alignHead); return; }
    if (route === 'blacklist') { renderBlacklist(); requestAnimationFrame(alignHead); return; }
    if (route === 'personagens') {
      v.innerHTML = `
        <div class="head">
          <div><h1>Personagens</h1><p>Clique em um personagem para abrir os detalhes</p></div>
          <div class="right">
            <button class="btn small" data-oopen title="Alterar a ordem dos personagens">↕ Ordenar</button>
            <div class="seg" role="group" aria-label="Visualização">
              <button data-cview="cards">Cartões</button><button data-cview="mapa" title="Qualidade dos equipamentos de todos os personagens">Mapa de equipamentos</button>
            </div>
          </div>
        </div>
        <div class="card fill"><div class="scroll" id="tbl"></div></div>`;
      renderChars(); return;
    }
    v.innerHTML = `
      <div class="head">
        <div><h1>Missões</h1><p id="sub"></p></div>
        <div class="right">
          <button class="btn small" data-oopen title="Alterar a ordem dos personagens">↕ Ordenar</button>
          <div class="colswrap">
            <button class="btn small" id="colsBtn" aria-haspopup="true"></button>
            <div class="colsmenu" id="colsMenu" role="group" aria-label="Colunas visíveis"></div>
          </div>
          <button class="btn small ghost" id="clearAll" title="Desmarcar todas as missões do período atual">Desmarcar tudo</button>
          <div class="seg pvis" role="group" aria-label="Painéis exibidos" title="Escolha quais painéis aparecem">
            <button data-pvis="weekly">Semanais</button><button data-pvis="daily">Diárias</button>
          </div>
          <div class="seg tabs" role="group" aria-label="Período">
            <button data-scope="weekly">Semanal</button><button data-scope="daily">Diário</button>
          </div>
        </div>
      </div>
      <div class="card fill"><div class="scroll" id="tbl"></div></div>`;
    renderTable();
  }
  const renderBody = () => (route === 'personagens' ? renderChars() : renderTable());

  // Missões fora da rotação da semana (V1–V3 que não estão ativas) não aparecem na tabela
  const liveTasks = sc => S.tasks[sc].slice();
  const tname = t => t.rotSel || t.name;   // coluna "V rot." mostra a missão do Vazio valendo na semana (V1, V2 ou V3)
  // Menu "Colunas": marcar/desmarcar, "só" para focar em uma, "Mostrar todas"
  function renderCols() {
    const list = liveTasks(scope), vis = list.filter(t => !isHidden(t.id)).length;
    const btn = $('#colsBtn'), menu = $('#colsMenu');
    btn.innerHTML = `Colunas <b>${vis}/${list.length}</b> ▾`;
    btn.classList.toggle('active', vis < list.length);
    btn.setAttribute('aria-expanded', String(colsOpen));
    menu.classList.toggle('open', colsOpen);
    menu.innerHTML = `<div class="mh">Colunas visíveis</div>` + list.map(t => `
      <div class="mi"><label><input type="checkbox" data-colt="${esc(t.id)}" ${isHidden(t.id) ? '' : 'checked'}> ${esc(tname(t))}</label>
      <button data-solo="${esc(t.id)}" title="Mostrar só esta coluna">só</button></div>`).join('') +
      `<div class="mf"><button class="btn small" data-showall ${vis === list.length ? 'disabled' : ''}>Mostrar todas</button></div>`;
  }

  let hc = -1;
  function setHc(i) {
    if (i === hc) return; hc = i;
    document.querySelectorAll('.hcol').forEach(x => x.classList.remove('hcol'));
    if (i > 0) document.querySelectorAll(`#tbl tbody tr:not(.blank) td:nth-child(${i + 1}), #tbl thead th:nth-child(${i + 1})`).forEach(x => x.classList.add('hcol'));
  }

  // monta o HTML de uma tabela de missões (semanal ou diária) com as colunas visíveis
  let onlyPend = false;   // faixa de resumo: mostrar só quem ainda tem missão pendente
  function tblParts(sc) {
    const all = activeChars(), allTasks = liveTasks(sc), tasks = allTasks.filter(t => !isHidden(t.id));
    const head = tasks.map(t => {
      const n = all.filter(c => isComplete(sc, t.id, c.id)).length, tot = all.length;
      const cls = n === tot && tot ? 'ok' : n === 0 ? 'bad' : 'warn';
      return `<th class="task${S.missionRewards[t.id] ? ' rwc' : ''}" data-task="${esc(t.id)}" draggable="true" tabindex="0" scope="col"><div class="th-in"><span class="tt">${esc(tname(t))}</span>${S.missionRewards[t.id] ? `<span class="cnt ${cls}">${n}/${tot}</span>` : `<span class="cnt ${cls}">${n}/${tot}</span>`}</div>
</th>`;
    }).join('');
    const rcell = (t, c, ru, d) => {
      const cnt = x => ru.filter(e => e.f === x).length, sum = ['2F', '3F'].map(x => cnt(x) ? cnt(x) + '× ' + x : '').filter(Boolean).join(' · ');
      const sign = x => { const n = cnt(x); return `<button type="button" class="rf ${x === '2F' ? 'f2' : 'f3'}${n ? ' on' : ''}" data-rc data-f="${x}" data-t="${esc(t.id)}" data-c="${c.id}" aria-label="${esc(c.name)}, ${esc(tname(t))}: somar ${x} (${n} feita${n === 1 ? '' : 's'})" title="${x}: ${n}× neste período. Clique: +${x} (+${esc(S.rewards[x])} ${rewardLabel(t.id)}). Botão direito: desfazer um">${x}${n > 1 ? `<sup>${n}</sup>` : ''}</button>`; };
      return `<span class="rcell" title="${sum ? sum + ' neste período' : ''}">${sign('2F')}${sign('3F')}</span>`;
    };
    const runs = {}; for (const e of S.mlog) if (e.ref && e.per === S.done[sc].key) (runs[e.ref] = runs[e.ref] || []).push(e);
    const rows = onlyPend ? all.filter(c => tasks.some(t => !isComplete(sc, t.id, c.id))) : all;
    const body = rows.map(c => {
      const full = tasks.length && tasks.every(t => isComplete(sc, t.id, c.id));
      const cells = tasks.map(t => {
        const d = isDone(sc, t.id, c.id), rw = !!S.missionRewards[t.id];
        const ru = rw && d ? runs[`${sc}:${t.id}:${c.id}`] || [] : [];
        // marcada sem itens: mesmo marcador de concluído das outras colunas (sem 2F/3F; clicar desmarca)
        if (rw && !(d && !ru.length)) { const st = ru.length >= 2 ? 2 : ru.length === 1 ? 1 : 0; return `<td class="rwc s${st}">${rcell(t, c, ru, d)}</td>`; }
        return `<td><button class="cell ${d ? 'done' : 'todo'}" data-c="${c.id}" data-t="${esc(t.id)}" aria-pressed="${d}" aria-label="${esc(c.name)} — ${esc(t.name)}: ${d ? 'concluído' : 'pendente'}">${d ? CHECK : XICON}</button></td>`;
      }).join('') + '<td class="fx"></td>';
      return `<tr data-id="${c.id}" class="${full ? 'all-done' : ''}"><td class="name"><div class="who">
        ${avatar(c)}<button class="nm" data-row="${c.id}" title="Marcar/desmarcar todas as missões de ${esc(c.name)}">${esc(c.name)}</button></div></td>${cells}</tr>`;
    }).join('');
    const html = !all.length ? `<div class="empty">Nenhum personagem ativo. Marque quem acompanhar no menu Personagens.</div>`
      : tasks.length && !rows.length ? `<div class="empty">Tudo concluído por aqui.<br><button class="btn small" data-onlypend style="margin-top:12px">Mostrar todos</button></div>`
      : !tasks.length ? `<div class="empty">Todas as colunas estão ocultas.<br><button class="btn small" data-showall style="margin-top:12px">Mostrar todas</button></div>`
      : `<table style="min-width:${NAMEW + tasks.reduce((a, t) => a + colW(t), 0)}px"><colgroup><col style="width:${NAMEW}px">${tasks.map(t => `<col style="width:${colW(t)}px">`).join('')}<col class="fx"></colgroup><thead><tr><th scope="col">Personagem</th>${head}<th class="fx" aria-hidden="true"></th></tr></thead>
      <tbody>${body}</tbody></table>`;
    return { html, all, tasks, allTasks, width: tasks.length ? NAMEW + tasks.reduce((a, t) => a + colW(t), 0) : 0 };
  }
  // com largura de sobra, mostra Semanal e Diário lado a lado
  function wantDual() {
    const v = $('#view'); if (!v || route !== 'missoes') return false;
    const w = sc => { const l = liveTasks(sc).filter(t => !isHidden(t.id)); return l.length ? Math.max(PANEMIN, NAMEW + l.reduce((a, t) => a + colW(t), 0)) : 0; };
    const a = w('weekly'), b = w('daily'); const cs = getComputedStyle(v), inner = v.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);   // área útil, sem as margens
    return !!(a && b && inner >= a + b + 14 + 4);
  }
  function ensureLayout(dual) {
    const v = $('#view'), cur = v.querySelector(':scope > .dual, :scope > .card.fill'), head = v.querySelector('.head');
    if (head) head.classList.toggle('dualmode', dual);
    if (!cur || cur.classList.contains('dual') === dual) return;
    cur.outerHTML = dual ? '<div class="dual"></div>' : '<div class="card fill"><div class="scroll" id="tbl"></div></div>';
  }
  const subText = sc => `${sc === 'weekly' ? 'Semanais' : 'Diárias'} · reinicia em ${fmtRemaining(nextReset(sc) - new Date())} (${fmtWhen(nextReset(sc))})`;
  // faixa de resumo: quanto falta em cada período (considera só as colunas visíveis) + filtro "só pendentes"
  function sumBarHTML() {
    const all = activeChars(), seg = sc => {
      const ts = liveTasks(sc).filter(t => !isHidden(t.id)), tot = ts.length * all.length;
      const left = ts.reduce((a, t) => a + all.filter(c => !isComplete(sc, t.id, c.id)).length, 0);
      return { sc, left, tot, label: sc === 'weekly' ? 'Semanais' : 'Diárias' };
    };
    const hid = S.paneHide || {}, list = (wantDual() ? ['weekly', 'daily'].filter(k => !hid[k]) : [scope]).map(seg);
    const lbl = list.length > 1;   // com um painel só, o nome do período já aparece nas abas
    return list.map(x => `<span class="sb ${x.left ? 'warn' : 'ok'}">${lbl ? `<b>${x.label}</b> ` : ''}${x.tot ? (x.left ? `faltam <em>${x.left}</em> de ${x.tot}` : 'tudo concluído') : 'sem colunas'}</span>`).join('') + `<button type="button" class="sbf${onlyPend ? ' on' : ''}" data-onlypend aria-pressed="${onlyPend}" title="Mostrar só os personagens que ainda têm alguma missão pendente">Só pendentes</button>`;
  }
  function renderTable() {
    const dual = wantDual(); ensureLayout(dual);
    hc = -1;
    if (dual) {
      for (const b of document.querySelectorAll('[data-scope]')) b.removeAttribute('aria-pressed');
      const hid2 = S.paneHide || (S.paneHide = {}), shown = ['weekly', 'daily'].filter(k => !hid2[k]);
      if (!shown.length) { hid2.weekly = hid2.daily = false; delete hid2.weekly; delete hid2.daily; shown.push('weekly', 'daily'); }
      for (const b of document.querySelectorAll('[data-pvis]')) b.setAttribute('aria-pressed', String(shown.includes(b.dataset.pvis)));
      $('.dual').classList.toggle('one', shown.length === 1);
      const PS = {}; shown.forEach(sc => { PS[sc] = tblParts(sc); });
      const cmpAll = shown.some(sc => PS[sc].width < 600);   // todos os painéis usam o mesmo cabeçalho, para terem a mesma altura
      $('.dual').innerHTML = shown.map(sc => {
        const P = PS[sc], hid = P.allTasks.length - P.tasks.length;
        return `<div class="card fill snug dp${cmpAll ? ' cmp' : ''}" data-sc="${sc}"><div class="dhd"><b>${sc === 'weekly' ? 'Semanais' : 'Diárias'}</b><span class="dsub" data-dsub="${sc}"></span><span class="sp"></span>
          <div class="colswrap pcw"><button class="btn small${hid ? ' active' : ''}" data-pcols="${sc}" aria-haspopup="true" aria-expanded="${pcolsOpen === sc}" title="Escolher quais colunas aparecem">Colunas <b>${P.tasks.length}/${P.allTasks.length}</b> ▾</button>
            <div class="colsmenu${pcolsOpen === sc ? ' open' : ''}" role="group" aria-label="Colunas visíveis"><div class="mh">Colunas visíveis</div>${P.allTasks.map(t => `<div class="mi"><label><input type="checkbox" data-colt="${esc(t.id)}" ${isHidden(t.id) ? '' : 'checked'}> ${esc(tname(t))}</label><button data-solo="${esc(t.id)}" title="Mostrar só esta coluna">só</button></div>`).join('')}<div class="mf"><button class="btn small" data-showall ${hid ? '' : 'disabled'}>Mostrar todas</button></div></div></div>${shown.length > 1 ? `<button class="btn small ghost" data-pvhide="${sc}" title="Ocultar este painel (reative em Painéis no topo)" aria-label="Ocultar painel">${EYE_OFF}</button>` : ''}<button class="btn small ghost" data-dclear="${sc}" title="Desmarcar todas as missões deste período">Desmarcar tudo</button></div>
          <div class="scroll dtbl" style="width:${Math.max(P.width, PANEMIN)}px;--n:${Math.max(P.all.length, 1)}">${P.html}</div></div>`;
      }).join('');
      updateSub(); fit(); return;
    }
    const sc = scope, P = tblParts(sc), { all, tasks } = P;
    for (const b of document.querySelectorAll('[data-scope]')) b.setAttribute('aria-pressed', String(b.dataset.scope === sc));
    updateSub(); renderCols();
    const box = $('#tbl');
    box.style.setProperty('--n', Math.max(all.length, 1));
    // com colunas ocultas a tabela encolhe junto com o cartão (sem faixa vazia nem painel extra)
    const snug = tasks.length > 0;
    box.parentElement.classList.toggle('snug', snug);
    box.style.width = snug ? `${P.width}px` : '100%';
    box.innerHTML = P.html;
    fit();
  }


  const NAMEW = 132, COLW = 112, PANEMIN = 412;   // PANEMIN: largura mínima de um painel (cabeçalho com botões)
  const colW = t => Math.max(COLW, Math.ceil(tname(t).length * 8.4) + 52);   // missão com recompensa: botões 2F / 3F / ↶ com contagem
  const colW0 = t => Math.max(COLW, Math.ceil(tname(t).length * 8.4) + 52);   // coluna cresce para o nome caber inteiro

  // ---------- Personagens: classe, nível, despertar, equipamentos, ordem ----------
  const clsName = id => clsList(id)[S.chars[id].cls] || '—';
  const gearCount = id => S.slots.filter(sl => { const g = S.chars[id].gear[sl.id]; return g && (g.n || g.l || Object.keys(g.v || {}).length); }).length;
  // catálogo de atributos (faixas de referência editáveis; p = valor em %)
  const ATTRS = [
    { k: 'Ataque', lo: 361, hi: 560 }, { k: 'Ataque Especial', lo: 602, hi: 1000 }, { k: 'Defesa', lo: 0, hi: 0 }, { k: 'Defesa Especial', lo: 0, hi: 0 },
    { k: 'HP', lo: 0, hi: 0 }, { k: 'Recuperação de MP/AP', lo: 4.02, hi: 8, p: 1 }, { k: 'Acerto Crítico', lo: 1.61, hi: 3.6, p: 1 },
    { k: 'Dano Crítico', lo: 16.08, hi: 32, p: 1 }, { k: 'Dano de Ataque pelas Costas', lo: 1.02, hi: 5, p: 1 },
    { k: 'Taxa de Crítico', lo: 0, hi: 0, p: 1 }, { k: 'Resistência a Crítico', lo: 0, hi: 0, p: 1 }, { k: 'Esquiva', lo: 0, hi: 0, p: 1 },
  ];
  const fmtN = (v, p) => { const n = Number(v) || 0; return p ? n.toFixed(2) : String(Math.round(n * 100) / 100); };
  // classe de cor conforme onde o valor está na faixa: q0 vazio · q1 baixo · q2 médio · q3 alto · q4 máximo
  function qcls(v, r) {
    if (!v) return 'q0';
    if (!(r.hi > r.lo)) return 'q3';
    if (v >= r.hi) return 'q4';
    const q = (v - r.lo) / (r.hi - r.lo);
    return q >= .66 ? 'q3' : q >= .33 ? 'q2' : 'q1';
  }
  const SLOT_ICO = {
    weapon: '<path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>',
    helmet: '<path d="M4 15a8 8 0 0116 0v3H4zM4 15h16M12 7v4"/>',
    upper: '<path d="M8 3l-5 4 3 4 2-1v11h8V10l2 1 3-4-5-4a4 4 0 01-8 0z"/>',
    lower: '<path d="M7 3h10l1 18h-4l-2-10-2 10H6z"/>',
    gloves: '<path d="M3 12c0-4 3-7 9-7s9 3 9 7M5 12v3h5v-3M14 12v3h5v-3M12 5v3"/>',
    boots: '<path d="M8 3h6v8l6 3v5H5v-4l3-2z"/>',
    cape: '<path d="M8 3h8l3 17-7-3-7 3z"/>',
    title: '<path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z"/>',
    acc1: '<path d="M3 17l2-9 4.5 4L12 5l2.5 7L19 8l2 9zM3 20h18"/>',
    acc2: '<path d="M4 6c5-3 11-3 16 0v5c0 5-3 8-8 10-5-2-8-5-8-10zM8 11l2.5 1M16 11l-2.5 1"/>',
    acc3: '<path d="M12 8C9 4 5 3 2 4c1 6 4 10 10 11M12 8c3-4 7-5 10-4-1 6-4 10-10 11M12 8v12"/>',
    acc4: '<path d="M5 19L15 5l2 2L8 20zM13 19l6-9 2 1-5 10z"/>',
    acc5: '<path d="M12 3l8 3v6c0 5-3 8-8 10-5-2-8-5-8-10V6z"/>',
    acc: '<path d="M12 3l2.2 5.3L20 9l-4.2 3.8L17 19l-5-3-5 3 1.2-6.2L4 9l5.8-.7z"/>',
    ring: '<circle cx="12" cy="15" r="6"/><path d="M9.5 6.5L12 3l2.5 3.5L12 9z"/>',
    necklace: '<path d="M4 4c0 8 3 11 8 11s8-3 8-11"/><path d="M12 15l-2.2 3.2L12 21l2.2-2.8z"/>',
    anklet: '<ellipse cx="12" cy="13" rx="8" ry="4"/><path d="M12 17v3M9 16.5l-1 3M15 16.5l1 3"/>',
    earring: '<circle cx="12" cy="6" r="2.5"/><path d="M12 8.5v3"/><path d="M12 11.5c-3 1.8-3 6.5 0 8.5 3-2 3-6.7 0-8.5z"/>',
    piercing: '<path d="M5 19L19 5"/><circle cx="19" cy="5" r="2.2"/><circle cx="5" cy="19" r="1.6"/>',
    _: '<path d="M12 2l8 6-8 14L4 8z"/>',
  };
  function slotIcon(sl) {
    if (sl.ic) return `<img src="${sl.ic}" alt="">`;
    return `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${SLOT_ICO[sl.id] || (/^acc/.test(sl.id) ? SLOT_ICO.acc : SLOT_ICO._)}</svg>`;
  }
  function charsFoot() {
    const list = S.order.map(id => BYID[id]), n = list.length;
    const avg = Math.round(list.reduce((s, c) => s + S.chars[c.id].level, 0) / n);
    return `<td>${n} personagens</td><td></td><td>Média ${avg}</td>
      <td><span class="awk-sum">D1 ${list.filter(c => S.chars[c.id].awk === 1).length} · D2 ${list.filter(c => S.chars[c.id].awk === 2).length}</span></td><td></td>
      <td>${list.filter(c => S.chars[c.id].on).length} / ${n}</td>`;
  }
  function renderChars() {
    for (const b of document.querySelectorAll('[data-cview]')) b.setAttribute('aria-pressed', String(b.dataset.cview === S.charView));
    return S.charView === 'mapa' ? renderMap() : renderCards();
  }
  // resumo da qualidade do equipamento de um personagem (média das rolagens dos espaços com valores)
  function charStats(id) {
    const st = S.chars[id], total = S.slots.length; let n = 0, sum = 0, cnt = 0;
    for (const sl of S.slots) {
      const g = st.gear[sl.id]; if (!g || !(g.n || g.l || Object.keys(g.v || {}).length)) continue;
      n++; const a = slotAvg(sl, g); if (a != null) { sum += a; cnt++; }
    }
    const avg = cnt ? sum / cnt : null;
    return { n, total, avg, tier: tierOf(avg), pct: avg == null ? null : Math.round(avg * 100) };
  }
  // item completo sem rolagem (só fixos ou título): conta como preenchido, em destaque próprio
  const fullNoRoll = (sl, g) => !!(g && g.n && (sl.grp === 'titulo' || (fixOf(sl, g.n) || {}).only));
  const GRPN = { arma: 'Arma', armadura: 'Armadura', acessorio: 'Acessórios', titulo: 'Título', joia: 'Joias' };
  let mapSort = 'ordem';
  function renderMap() {
    const box = $('#tbl'); box.parentElement.classList.remove('snug'); box.style.width = '100%';
    const ORD = ['arma', 'armadura', 'acessorio', 'joia', 'titulo'], slots = S.slots.slice().sort((a, b) => ORD.indexOf(a.grp) - ORD.indexOf(b.grp)), groups = [], firsts = new Set();
    for (const sl of slots) { const l = groups[groups.length - 1]; if (l && l.g === sl.grp) l.n++; else { groups.push({ g: sl.grp, n: 1 }); firsts.add(sl.id); } }
    let list = S.order.map(id => BYID[id]);
    const stats = Object.fromEntries(list.map(c => [c.id, charStats(c.id)]));
    if (mapSort === 'media') list = list.slice().sort((a, b) => (stats[b.id].avg ?? -1) - (stats[a.id].avg ?? -1));
    const fc = sl => firsts.has(sl.id) ? ' gs' : '';
    const rows = list.map(c => {
      const st = S.chars[c.id], cs = stats[c.id];
      const cells = slots.map(sl => {
        const g = st.gear[sl.id], a = slotAvg(sl, g), has = g && (g.n || g.l || Object.keys(g.v || {}).length);
        const lines = [`${c.name} · ${sl.name}${g && g.n ? ' (' + g.n + ')' : ''}`];
        if (a != null) { lines.push(`Média: ${Math.round(a * 100)}% da faixa`); for (const r of sl.rec) { const v = g.v && g.v[r.k]; if (v) lines.push(`${r.k}: ${fmtN(v, r.p)}${r.p ? '%' : ''}${r.hi > r.lo ? ' (' + Math.round(fracOf(v, r) * 100) + '%)' : ''}`); } }
        else lines.push(fullNoRoll(sl, g) ? 'Atributos fixos (completo)' : has ? 'Preenchido, sem atributos' : 'Vazio');
        const tip = lines.join('\n');
        const txt = sl.grp === 'titulo' ? (g && g.n ? g.n.replace('Abissal', 'Ab.') : '') : a != null ? Math.round(a * 100) : fullNoRoll(sl, g) ? '✓' : (has ? '·' : '');
        return `<td class="${fc(sl).trim()}"><button class="mc ${a != null ? tierOf(a) : fullNoRoll(sl, g) ? 'qf' : has ? 'qh' : 'q0'}" data-open="${c.id}" title="${esc(tip)}" aria-label="${esc(lines[0] + ': ' + lines[1])}">${txt}</button></td>`;
      }).join('');
      return `<tr class="${st.on ? '' : 'off'}"><td class="name"><button class="mwho" data-open="${c.id}" title="Abrir ${esc(c.name)}">${avatar(c)}<span>${esc(c.name)}</span></button></td>
        <td class="mavg"><span class="mb ${cs.tier}" title="Média geral dos espaços com atributos">${cs.pct == null ? '–' : cs.pct + '%'}</span><small>${cs.n}/${cs.total}</small></td>${cells}</tr>`;
    }).join('');
    const withAvg = list.filter(c => stats[c.id].avg != null), gAvg = withAvg.length ? withAvg.reduce((x, c) => x + stats[c.id].avg, 0) / withAvg.length : null;
    const best = withAvg.length ? withAvg.reduce((x, c) => stats[c.id].avg > stats[x.id].avg ? c : x) : null;
    const items = list.reduce((x, c) => x + stats[c.id].n, 0), tot = list.length * slots.length;
    box.parentElement.classList.add('mapmode'); box.style.setProperty('--n', Math.max(list.length, 1));
    const short = n => n.length > 9 ? n.slice(0, 7) + '.' : n;
    box.innerHTML = `<div class="mtop">
        <div class="mstats"><span class="mbig"><b class="${gAvg == null ? 'q0' : tierOf(gAvg)}">${gAvg == null ? '–' : Math.round(gAvg * 100) + '%'}</b> média geral</span><span><b>${withAvg.length}</b>/${list.length} personagens</span><span><b>${items}</b>/${tot} itens</span></div>
        <div class="mtools"><div class="seg" role="group" aria-label="Ordenar o mapa"><button data-msort="ordem" aria-pressed="${mapSort === 'ordem'}">Padrão</button><button data-msort="media" aria-pressed="${mapSort === 'media'}">Maior média</button></div></div></div>
      <table class="gmap"><colgroup><col class="c1"><col class="c2">${slots.map(() => '<col>').join('')}</colgroup><thead>
      <tr><th rowspan="2" class="name" scope="col">Personagem</th><th rowspan="2" scope="col" title="Média das rolagens · espaços preenchidos">Média</th>${groups.map(g => `<th colspan="${g.n}" class="mg gs" scope="colgroup">${GRPN[g.g] || g.g}</th>`).join('')}</tr>
      <tr>${slots.map(sl => `<th scope="col" class="ms${fc(sl)}" title="${esc(sl.name)}">${esc(short(sl.name))}</th>`).join('')}</tr></thead>
      <tbody>${rows || `<tr><td colspan="${slots.length + 2}" class="mempty">Nenhum personagem para mostrar.</td></tr>`}</tbody>
      </table>`;
    fitMap();
  }
  // ajusta a altura das linhas para o mapa caber na janela, sem rolagem
  function fitMap() {
    const tbl = $('#tbl'), g = $('.gmap', tbl); if (!g) return;
    const n = Math.max($$('tbody tr', g).length, 1), avail = tbl.clientHeight - $('.mtop', tbl).offsetHeight - g.tHead.offsetHeight - 6;
    tbl.style.setProperty('--rh', clamp(Math.floor(avail / n), 18, 36) + 'px');
  }
  addEventListener('resize', () => { if (route === 'personagens' && S.charView === 'mapa') fitMap(); });
  // cartões: escolhe colunas/linhas para caber tudo sem rolagem (modo compacto quando a altura é pouca)
  function fitCards() {
    const g = document.querySelector('.cgrid'); if (!g || route !== 'personagens' || S.charView !== 'cards') return;
    const n = g.children.length; if (!n) return;
    const cs = getComputedStyle(g), gap = 10, px = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), py = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    g.style.gridTemplateColumns = ''; g.style.gridTemplateRows = ''; g.classList.remove('compact');
    const W = g.clientWidth - px, H = g.parentElement.clientHeight - py;
    const opts = [];
    for (let c = 2; c <= 10; c++) { const r = Math.ceil(n / c), cw = (W - (c - 1) * gap) / c, ch = (H - (r - 1) * gap) / r; opts.push({ c, r, cw, ch }); }
    const ok = (o, minW, minH) => o && o.cw >= minW && o.ch >= minH, o5 = opts.find(x => x.c === 5);
    let o = null, compact = false;
    if (ok(o5, 200, 160)) o = o5;
    else if (ok(o5, 180, 100)) { o = o5; compact = true; }
    else if ((o = opts.find(x => ok(x, 200, 160)))) { /* normal */ }
    else if ((o = opts.find(x => ok(x, 180, 100)))) compact = true;
    else { o = opts.filter(x => x.cw >= 180).sort((a, b) => b.ch - a.ch)[0] || opts[0]; compact = true; g.style.height = 'auto'; }
    g.classList.toggle('compact', compact);
    // cartões largos: avatar grande à esquerda e textos proporcionais à altura do cartão
    const ch = Math.min(o.ch, 156);   // cartões não esticam para preencher a tela: ficam compactos, com avatar ao lado
    const k = clamp(ch / 165, 1, 1.2), wide = o.cw / ch >= 1.5 && ch >= 135;
    g.classList.toggle('wide', wide); g.style.setProperty('--k', k.toFixed(2));
    g.style.setProperty('--av', clamp(ch * 0.42, 44, 68).toFixed(0) + 'px');
    g.style.gridTemplateColumns = `repeat(${o.c}, minmax(0, 1fr))`; g.style.gridTemplateRows = `repeat(${o.r}, minmax(0, ${Math.floor(ch)}px))`;
  }
  addEventListener('resize', fitCards);
  // destaque da coluna sob o mouse
  document.addEventListener('mouseover', e => {
    const tb = e.target.closest?.('.gmap'); const old = $$('.gmap .hcol'); old.forEach(x => x.classList.remove('hcol'));
    if (!tb) return; const td = e.target.closest('td'); if (!td || td.classList.contains('name') || td.cellIndex < 2) return;
    tb.querySelectorAll('tbody tr, tfoot tr').forEach(tr => tr.cells[td.cellIndex]?.classList.add('hcol'));
  });

  // missões do período: feitas / total (só colunas visíveis)
  function missStats(id, sc) {
    const ts = liveTasks(sc).filter(t => !isHidden(t.id)); let d = 0;
    for (const t of ts) if (isDone(sc, t.id, id)) d++;
    return { d, n: ts.length };
  }
  function renderCards() {
    const box = $('#tbl'); box.parentElement.classList.remove('snug', 'mapmode'); box.style.width = '100%';
    box.innerHTML = `<div class="cgrid">${S.order.map(id => BYID[id]).map(c => {
      const st = S.chars[c.id], info = INFO[c.id] || {}, q = charStats(c.id), w = missStats(c.id, 'weekly'), dl = missStats(c.id, 'daily');
      const strip = S.slots.map(sl => { const g = st.gear[sl.id], a = slotAvg(sl, g), has = g && (g.n || g.l || Object.keys(g.v || {}).length); return `<i class="${a != null ? tierOf(a) : fullNoRoll(sl, g) ? 'qf' : has ? 'qh' : 'q0'}" title="${esc(sl.name)}${a != null ? ': ' + Math.round(a * 100) + '%' : fullNoRoll(sl, g) ? ': atributos fixos' : has ? ': preenchido' : ': vazio'}"></i>`; }).join('');
      const mp = m => `<span class="mp${m.n && m.d === m.n ? ' ok' : ''}">${m.d}/${m.n}</span>`;
      return `<div class="ccard ${st.on ? '' : 'off'}" data-id="${c.id}" data-open="${c.id}" tabindex="0" role="button" style="--cbg:${info.bg || '#888'};--cbd:${info.border || '#555'}" aria-label="Abrir detalhes de ${esc(c.name)}" title="Clique para abrir os detalhes">
        <div class="ctop"><div class="cp">${avatar(c)}</div>
          <div class="cm"><b>${esc(c.name)}</b><span class="ccls">${esc(clsName(c.id))}</span>
            <div class="cbadges"><span class="bd">Lv. ${st.level}</span>${st.awk ? `<span class="bd aw a${st.awk}">D${st.awk}</span>` : ''}${st.on ? '' : '<span class="bd off">fora das missões</span>'}</div></div></div>
        ${S.slots.length ? `<div class="csum">
          <div class="cq ${q.tier}" title="${q.n} de ${q.total} espaços preenchidos${q.pct == null ? '' : ' · média das rolagens ' + q.pct + '%'}"><span class="cstrip">${strip}</span><span class="cqt"><b>${q.pct == null ? '–' : q.pct + '%'}</b><small>média · ${q.n}/${q.total} itens</small></span></div>
          ${st.on ? `<div class="cmis" title="Missões concluídas neste período"><span>Semanais ${mp(w)}</span><span>Diárias ${mp(dl)}</span></div>` : ''}</div>` : ''}
      </div>`;
    }).join('')}</div>`;
    fitCards();
  }

  // ---------- Detalhe do personagem (janela) ----------
  let curChar = null, onlyOn = false; const curTab = 'eq';   // só a aba Equipamentos (o código das runas fica guardado, sem uso)
  function openChar(id) { curChar = id; $('#cdlg').classList.add('open'); renderChar(); $('#cclose').focus(); }
  function closeChar() {
    const m = $('#cdlg'); if (!m.classList.contains('open')) return;
    m.classList.remove('open'); curChar = null; if (route === 'personagens') renderChars();
  }
  function setSwitch(open) { const m = $('#cmenu'), b = $('#cswitch'); if (!m) return; m.hidden = !open; b.setAttribute('aria-expanded', open); if (open) { const f = $('#cfind'); f.value = ''; filterSwitch(); f.focus(); } }
  function filterSwitch() {
    const q = ($('#cfind').value || '').trim().toLowerCase();
    $$('.cmi', $('#cmenu')).forEach(b => { const id = b.dataset.pick, nm = BYID[id].name.toLowerCase(); b.hidden = (q && !nm.includes(q)) || (onlyOn && !S.chars[id].on && id !== curChar); });
  }
  function stepChar(d) { const n = S.order.length; curChar = S.order[(S.order.indexOf(curChar) + d + n) % n]; renderChar(); }
  function renderChar() {
    const c = BYID[curChar], st = S.chars[curChar], info = INFO[curChar] || {};
    $('#cbody').innerHTML = `
      <div class="chead" style="--cbg:${info.bg || '#888'};--cbd:${info.border || '#555'}">
        <div class="cwho"><button class="cwbtn" id="cswitch" aria-haspopup="true" aria-expanded="false" title="Trocar de personagem"><span class="cport">${avatar(c)}</span><h2 id="ctitle">${esc(c.name)}</h2><span class="chev" aria-hidden="true"></span></button>
          <div class="cmenu" id="cmenu" role="group" aria-label="Personagens" hidden><div class="cmtools"><input type="search" id="cfind" placeholder="Buscar personagem…" autocomplete="off" aria-label="Buscar personagem"><label class="cmon"><input type="checkbox" id="conly" ${onlyOn ? 'checked' : ''}> só nas missões</label></div>${S.order.map(id => { const q = BYID[id]; return `<button class="cmi${id === curChar ? ' cur' : ''}${S.chars[id].on ? '' : ' off'}" data-pick="${id}" ${id === curChar ? 'aria-current="true"' : ''}>${avatar(q)}<span>${esc(q.name)}</span></button>`; }).join('')}</div></div>
        <div class="ctrls">
          <div class="pill" title="Nível (1 a 90)"><span class="pl">Nível</span><button class="pstep" data-lstep="-1" aria-label="Diminuir nível" tabindex="-1">&minus;</button><input id="cLvl" type="number" min="1" max="90" value="${st.level}" data-clvl aria-label="Nível (1 a 90)"><button class="pstep" data-lstep="1" aria-label="Aumentar nível" tabindex="-1">+</button></div>
          <label class="pill sel" title="Classe / promoção"><span class="pl">Classe</span><select id="cCls" data-ccls aria-label="Classe">${clsList(c.id).map((n, i) => `<option value="${i}" ${i === st.cls ? 'selected' : ''}>${i + 1}ª · ${esc(n)}</option>`).join('')}</select></label>
          <div class="pill" role="group" aria-label="Despertar"><span class="pl">Despertar</span><div class="awkseg sm">${[0, 1, 2].map(n => `<button data-cawk="${n}" class="a${n}" aria-pressed="${st.awk === n}">${AWK[n]}</button>`).join('')}</div></div>
          <div class="pill attrwrap partwrap"><button class="abtn" id="partBtn" aria-haspopup="true" aria-expanded="false" title="Escolher quais partes do equipamento aparecem">${partLabel()}</button>
            <div class="attrmenu" id="partMenu" role="group" aria-label="Partes exibidas" hidden>${partMenuHTML()}</div></div>
          <div class="pill attrwrap"${curTab === 'eq' ? '' : ' style="display:none"'}><button class="abtn" id="attrBtn" aria-haspopup="true" aria-expanded="false" title="Escolher quais atributos aparecem para este personagem">${attrLabel(st)}</button>
            <div class="attrmenu" id="attrMenu" role="group" aria-label="Atributos exibidos" hidden>${attrMenuHTML(st)}</div></div>
        </div>
        <div class="cnav">
          <button class="xbtn" id="cclose" aria-label="Fechar detalhes" title="Fechar (Esc)"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      </div>
      <div class="cpane">${curTab === 'rn' ? runesHTML(st) : S.slots.length ? eqHTML(st) : `<p class="note">Nenhum espaço de equipamento.</p>`}</div>`;
    fitEq();
  }

  // ---------- Equipamentos: tabela compacta por espaço ----------
  // % de um atributo = posição do valor entre o mínimo e o máximo da faixa (0 % = mínimo, 100 % = máximo)
  function pctOf(v, r) { return !v ? null : r.hi > r.lo ? Math.round(clamp((v - r.lo) / (r.hi - r.lo), 0, 1) * 100) : null; }
  function slotAvg(sl, g) {   // média das rolagens (atributo vazio conta 0)
    const rs = (sl.rec || []).filter(r => r.hi > r.lo); if (!rs.length || !Object.keys((g && g.v) || {}).length) return null;
    return rs.reduce((a, r) => a + (fracOf(g.v[r.k], r) || 0), 0) / rs.length;
  }
  const tierOf = f => f == null ? 'q0' : f < .25 ? 'q1' : f < .5 ? 'q2' : f < .85 ? 'q3' : f < .95 ? 'q4' : 'q5';
  const fracOf = (v, r) => !v ? null : r.hi > r.lo ? clamp((v - r.lo) / (r.hi - r.lo), 0, 1) : 1;
  const ABBR = { 'Ataque': 'Ataque', 'Recuperação de MP/AP': 'MP/AP', 'Ataque Especial': 'Atq.Esp', 'Acerto Crítico': 'Acerto', 'Dano Crítico': 'Crít.', 'Dano de Ataque pelas Costas': 'Costas', 'Defesa': 'Defesa', 'Defesa Especial': 'Def. Esp.', 'HP': 'HP', 'Taxa de Crítico': 'Taxa Crít.', 'Resistência a Crítico': 'Res. Crít.', 'Esquiva': 'Esquiva' };
  const abbr = k => ABBR[k] || (k.length > 9 ? k.slice(0, 8) + '.' : k);
  // máscara: atributos em % usam vírgula e 2 casas (6,66%); os demais são inteiros
  function maskVal(v, p) { if (!v) return ''; return p ? String(Number(v).toFixed(2)).replace('.', ',') + '%' : String(Math.round(v)); }
  // vazio e 0 limpam o campo; fora da faixa do jogo, usa o limite (acima do máximo → máximo, abaixo do mínimo → mínimo)
  function limitVal(sid, k, x) {
    if (!x || x < 0) return 0;
    const sl = S.slots.find(q => q.id === sid), r = sl && sl.rec.find(q => q.k === k);
    if (r && r.hi > r.lo) x = clamp(x, r.lo, r.hi);
    return r && r.p ? Math.round(x * 100) / 100 : Math.round(x);
  }
  function readVal(str) { return num(String(str).replace('%', '').replace(',', '.')); }
  function sanitize(t) {   // enquanto digita: só dígitos; nos % a vírgula entra sozinha (6,66 · 31,28) com no máximo 2 casas
    let x = t.value.replace('%', '');
    if (t.dataset.pm) {
      const c = t.closest('.vc'), sl = c && S.slots.find(q => q.id === c.dataset.s), r = sl && sl.rec.find(q => q.k === t.dataset.gv);
      const il = r && r.hi >= 1 ? String(Math.floor(r.hi)).length : 1;   // dígitos antes da vírgula, pelo máximo da faixa
      const d = x.replace(/\D/g, '').slice(0, il + 2);
      x = d.length > il ? d.slice(0, il) + ',' + d.slice(il) : d;
    } else x = x.replace(/\D/g, '').slice(0, 5);
    if (x !== t.value) t.value = x;
  }
  const LBL = { 'Vitalidade': 'Vitalid.', 'Resistência a Contaminação': 'Res. Contam.', 'Recuperação de HP': 'Rec. HP', 'Nível Mínimo': 'Nív. Mín.', 'Ganho de GP': 'Ganho GP', 'Defesa Especial': 'Def. Esp.', 'Ataque': 'Ataque', 'Recuperação de MP/AP': 'MP/AP', 'Ataque Especial': 'Atq. Esp.', 'Acerto Crítico': 'Acerto Crit.', 'Dano Crítico': 'Dano Crit.', 'Dano de Ataque pelas Costas': 'Costas' };
  const lbl = k => LBL[k] || abbr(k);
  // uma linha de atributo (em coluna, como no jogo): nome · valor atual · % da faixa
  function rowHTML(r, v) {
    const f = fracOf(v, r), pc = f == null || !(r.hi > r.lo) ? null : Math.round(f * 100);
    return `<label class="vrow ${tierOf(f)}" data-k="${esc(r.k)}" style="--w:${Math.round((f || 0) * 100)}%" title="${esc(r.k)}${r.hi > r.lo ? ` (${fmtN(r.lo, r.p)} ~ ${fmtN(r.hi, r.p)})` : ''}">
      <span class="vl">${esc(lbl(r.k))}${r.p ? ' %' : ''}</span><input type="text" inputmode="${r.p ? 'decimal' : 'numeric'}" autocomplete="off" data-gv="${esc(r.k)}" ${r.p ? 'data-pm="1"' : ''} value="${maskVal(v, r.p)}" placeholder="–" aria-label="${esc(r.k)}: valor atual"><span class="vp">${pc == null ? '' : pc + '%'}</span></label>`;
  }
  // quais linhas de atributo aparecem (escolha por personagem)
  const attrNames = () => { const o = []; S.slots.forEach(sl => (sl.rec || []).forEach(r => { if (!o.includes(r.k)) o.push(r.k); })); return o; };
  function attrLabel(st) { const n = attrNames(), sh = n.filter(k => !(st.hideAttr || {})[k]).length; return `Atributos <b>${sh}/${n.length}</b>`; }
  function attrMenuHTML(st) {
    return `<div class="amh">Atributos exibidos</div>${attrNames().map(k => `<label class="aopt"><input type="checkbox" data-attr="${esc(k)}" ${(st.hideAttr || {})[k] ? '' : 'checked'}><span>${esc(k)}</span></label>`).join('')}
      <div class="amf"><button data-attrall="show">Mostrar todos</button><button data-attrall="apply" title="Usar esta seleção em todos os personagens">Aplicar a todos</button></div>`;
  }
  const PARTS = [['armadura', 'Armadura'], ['arma', 'Arma'], ['acessorio', 'Acessórios'], ['titulo', 'Título'], ['joia', 'Joias']];
  const slotHidden = sl => !!S.eqItems[sl.id];
  const visSlots = () => S.slots.filter(x => !slotHidden(x));
  const partLabel = () => `Itens <b>${visSlots().length}/${S.slots.length}</b>`;
  function normEq() {
    if (!visSlots().length) S.eqItems = {};
    S.eqHide = {};
    for (const [g] of PARTS) { const l = S.slots.filter(x => x.grp === g); if (l.length && l.every(slotHidden)) S.eqHide[g] = true; }
  }
  function partMenuHTML() {
    return `<div class="amh">Itens exibidos</div><div class="pmgrid">${PARTS.map(([g, n]) => {
      const l = S.slots.filter(x => x.grp === g); if (!l.length) return '';
      return `<div class="pmg"><label class="aopt pmh"><input type="checkbox" data-pgrp="${g}" ${l.every(x => !slotHidden(x)) ? 'checked' : ''}><span>${n}</span></label>${l.map(x => `<label class="aopt"><input type="checkbox" data-pitem="${esc(x.id)}" ${slotHidden(x) ? '' : 'checked'}><span>${esc(x.name)}</span></label>`).join('')}</div>`;
    }).join('')}</div><div class="amf"><button data-partall="show">Mostrar todos</button></div>`;
  }
  function fillPartMenu() {
    const m = $('#partMenu'); if (!m) return; m.innerHTML = partMenuHTML();
    for (const [g] of PARTS) { const el = m.querySelector(`[data-pgrp="${g}"]`), l = S.slots.filter(x => x.grp === g); if (el) el.indeterminate = !el.checked && l.some(x => !slotHidden(x)); }
    $('#partBtn').innerHTML = partLabel();
  }
  function afterEqChange() { normEq(); save(); fillPartMenu(); refreshEq(); }
  function setPartMenu(open) { const m = $('#partMenu'), b = $('#partBtn'); if (!m) return; m.hidden = !open; b.setAttribute('aria-expanded', open); }
  // aproveita a altura livre do modal: distribui o espaço que sobra entre as linhas de atributos
  function fitEq() {
    const eq = $('.eq', $('#cdlg')), cb = $('.cbody', $('#cdlg')); if (!eq || !cb) return;
    const room = () => cb.getBoundingClientRect().bottom - parseFloat(getComputedStyle(cb).paddingBottom) - eq.getBoundingClientRect().bottom - 6;
    eq.style.setProperty('--rx', '0px'); if (eq.classList.contains('focus')) return;
    const levels = Math.max(eq.className.match(/rows(\d)/)?.[1] | 0, 1) * 6;
    let rx = clamp(Math.floor(room() / levels * 10) / 10, 0, 14);
    eq.style.setProperty('--rx', rx + 'px');
    for (let i = 0; i < 40 && rx > 0 && room() < 0; i++) { rx = Math.max(0, rx - 0.5); eq.style.setProperty('--rx', rx + 'px'); }   // confere o resultado real (o card mais alto manda)
  }
  addEventListener('resize', () => { if ($('#cdlg').classList.contains('open')) fitEq(); });
  if (document.fonts) { document.fonts.ready.then(() => { if ($('#cdlg').classList.contains('open')) fitEq(); }); document.fonts.addEventListener?.('loadingdone', () => { if ($('#cdlg').classList.contains('open')) fitEq(); }); }
  function refreshEq() {
    const st = S.chars[curChar], eq = $('.eq', $('#cdlg')); if (!eq) return;
    eq.outerHTML = eqHTML(st); $('#attrBtn').innerHTML = attrLabel(st); fitEq();
  }
  function setAttrMenu(open) { const m = $('#attrMenu'), b = $('#attrBtn'); if (!m) return; m.hidden = !open; b.setAttribute('aria-expanded', open); }
  function slotHTML(sl, st) {
    const g = st.gear[sl.id] || {}, v = g.v || {}, fxo = fixOf(sl, g.n), only = !!(fxo && fxo.only), hasRec = (sl.rec || []).length > 0 && !only;
    const refino = hasRec && sl.grp !== 'acessorio' && sl.grp !== 'joia';   // acessórios e joias não têm refino
    const inline = sl.opts && (sl.grp === 'arma' || sl.grp === 'armadura' || sl.grp === 'acessorio');   // menu ao lado do nome
    const sel = sl.opts ? `<select class="vsel${g.n ? ' on' : ''}${inline ? ' in' : ''}" data-gs aria-label="${esc(sl.name)}"><option value="">—</option>${sl.opts.map(o => `<option ${o === g.n ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : '';
    const fxRow = f => `<div class="vrow fx" title="${esc(f.k)} (fixo)"><span class="vl">${esc(lbl(f.k))}${f.p ? ' %' : ''}</span><span class="fv">${String(f.p ? f.v.toFixed(2).replace('.', ',') + '%' : f.v) + (f.u ? ' ' + f.u : '')}</span><span class="vp">fixo</span></div>`;
    return `<div class="vc${hasRec ? '' : ' simple'}" data-s="${esc(sl.id)}"><div class="vh"><button type="button" class="iico xs icobtn${visSlots().length === 1 ? ' on' : ''}" data-sfocus="${esc(sl.id)}" aria-pressed="${visSlots().length === 1}" title="${visSlots().length === 1 ? 'Mostrar todos os itens' : 'Destacar só ' + esc(sl.name)}" aria-label="${visSlots().length === 1 ? 'Mostrar todos os itens' : 'Destacar só ' + esc(sl.name)}">${slotIcon(sl)}</button>
      <b class="vn" title="${esc(sl.name)}">${esc(sl.name)}</b>${inline ? sel : ''}
      ${fxo && !only ? `<button class="fxbtn" data-fxt aria-haspopup="true" title="Atributos fixos deste item (não mudam)">Fixos ${fxo.list.length}</button>` : ''}
      ${refino ? `<label class="vr" title="Refino (0 a 18)">+<input type="number" min="0" max="18" data-gl value="${g.l || ''}" placeholder="0" aria-label="${esc(sl.name)}: refino"></label>` : ''}</div>
      ${inline ? '' : sel}
      ${hasRec ? `<div class="vrows">${sl.rec.filter(r => !(st.hideAttr || {})[r.k]).map(r => rowHTML(r, v[r.k])).join('')}</div>` : ''}
      ${fxo && only ? `<div class="vrows fixrows">${fxo.list.map(fxRow).join('')}</div>` : ''}
      ${fxo && !only ? `<div class="fxlist" role="group" aria-label="Atributos fixos"><h6>Atributos fixos</h6>${fxo.list.map(fxRow).join('')}</div>` : ''}</div>`;
  }
  // layout: armadura em cima; arma + acessórios no meio; resumo + joias embaixo
  // totais acumulados: soma dos valores de todos os itens, só para os atributos ativos (visíveis) do personagem
  function totalsHTML(st) {
    const hid = st.hideAttr || {}, sum = {}, fxs = {}, pc = {}, extra = [], names = attrNames();
    for (const sl of S.slots) {
      const g = st.gear[sl.id] || {}, fxo = fixOf(sl, g.n);
      if (!(fxo && fxo.only)) for (const r of sl.rec || []) { pc[r.k] = !!r.p; const v = (g.v || {})[r.k]; if (v) sum[r.k] = (sum[r.k] || 0) + v; }
      if (fxo) for (const f of fxo.list) { pc[f.k] = !!f.p; sum[f.k] = (sum[f.k] || 0) + f.v; fxs[f.k] = (fxs[f.k] || 0) + f.v; if (!names.includes(f.k) && !extra.includes(f.k)) extra.push(f.k); }
    }
    const rows = names.filter(k => !hid[k]).concat(extra);   // atributos ativos (+ os que só existem como fixos, ex.: Res. Contaminação)
    const fm = (k, v) => pc[k] ? v.toFixed(2).replace('.', ',') + '%' : Math.round(v).toLocaleString('pt-BR');
    return `<div class="th"><b>Totais</b></div>` + (rows.length ? rows.map(k => `<div class="tr${sum[k] ? '' : ' z'}" title="${esc(k)}${fxs[k] ? ': ' + fm(k, Math.round((sum[k] - fxs[k]) * 100) / 100) + ' dos itens + ' + fm(k, fxs[k]) + ' fixos' : ''}"><span class="tl">${esc(lbl(k))}${pc[k] ? ' %' : ''}</span><b class="tv">${sum[k] ? fm(k, Math.round(sum[k] * 100) / 100) : '–'}</b></div>`).join('') : '<p class="rhint">Nenhum atributo ativo.</p>');
  }
  function updTotals() { const el = $('#eqTot'); if (el) el.innerHTML = totalsHTML(S.chars[curChar]); }
  function eqHTML(st) {
    normEq();
    const vis = visSlots(), partial = PARTS.some(([g]) => { const l = S.slots.filter(x => x.grp === g), h = l.filter(slotHidden).length; return h > 0 && h < l.length; });
    if (partial) return `<div class="eq focus f${Math.min(vis.length, 5)}"><div class="fcards">${vis.map(x => slotHTML(x, st)).join('')}</div><div class="vc tot strip" id="eqTot">${totalsHTML(st)}</div></div>`;
    const grp = (g, t) => { const l = S.slots.filter(x => x.grp === g); return l.length && !S.eqHide[g] ? `<section class="vg g-${g}" style="--cols:${l.length}"><h5>${t}</h5><div class="vcards">${l.map(x => slotHTML(x, st)).join('')}</div></section>` : ''; };
    const flags = PARTS.filter(([k]) => S.eqHide[k]).map(([k]) => ' no-' + k).join('');
    const nrows = [!S.eqHide.armadura, !S.eqHide.arma || !S.eqHide.acessorio, !S.eqHide.titulo || !S.eqHide.joia].filter(Boolean).length;   // menos linhas → cards maiores
    const rowsCls = ' rows' + Math.max(nrows, 1);
    return `<div class="eq${flags}${rowsCls}">${grp('armadura', 'Armadura')}${grp('arma', 'Arma')}${grp('acessorio', 'Acessórios')}${grp('titulo', 'Título')}${grp('joia', 'Joias')}<div class="vc tot strip" id="eqTot">${totalsHTML(st)}</div></div>`;
  }
  // atualiza só o que mudou, sem recriar os campos (o foco continua onde está)
  function updCard(card) {
    updTotals();
    const st = S.chars[curChar], sl = S.slots.find(x => x.id === card.dataset.s), g = st.gear[sl.id] || {}, v = g.v || {};
    card.querySelectorAll('.vrow').forEach(c => {
      const r = sl.rec.find(x => x.k === c.dataset.k); if (!r) return;
      const f = fracOf(v[r.k] || 0, r), pc = f == null || !(r.hi > r.lo) ? null : Math.round(f * 100);
      c.className = 'vrow ' + tierOf(f); c.style.setProperty('--w', Math.round((f || 0) * 100) + '%');
      c.querySelector('.vp').textContent = pc == null ? '' : pc + '%';
    });
  }
  // ---------- Runas: cálculo e interface ----------
  const fmtI = n => Math.floor(n + 1e-9).toLocaleString('pt-BR');
  const fmtRune = (k, v) => RUNE_INT.includes(k) ? fmtI(v) : v.toFixed(2).replace('.', ',') + '%';
  function runeCalc(r) {
    if (!r || r.t == null || r.r == null || !r.p) return null;
    const b1 = RUNE_BASE[r.p][0] * RUNE_MULT[r.r][r.t], f1 = b1 * RUNE_E1[r.e || 0], out = { p: { k: r.p, v: f1, d: f1 - b1 } };
    if (r.s) { const b2 = RUNE_BASE[r.s][1] * RUNE_MULT2[r.t], f2 = b2 * RUNE_E2[r.e2 || 0]; out.s = { k: r.s, v: f2, d: f2 - b2 }; }
    return out;
  }
  const runeCount = st => RUNE_SHAPES.filter(sh => runeCalc((st.runes || {})[sh.id])).length;
  const runeLine = (o, lbl) => `<div class="rln"><span class="rk">${lbl}</span><span class="rn1">${esc(o.k)}</span><b class="rv">${fmtRune(o.k, o.v)}</b>${o.d > 0.0001 ? `<small class="rd">+${fmtRune(o.k, o.d)}</small>` : ''}</div>`;
  function runeCard(sh, st) {
    const r = (st.runes || {})[sh.id] || {}, c = runeCalc(r), rc = r.r != null ? ' rr' + r.r : '';
    const opt = (v, txt, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(txt)}</option>`;
    const sec = RUNE_SEC.filter(k => k !== r.p);
    const stones = r.t != null ? (() => { const spent = RUNE_STONES[r.t].slice(0, r.e || 0).reduce((a, b) => a + b, 0), nx = (r.e || 0) < 10 ? RUNE_STONES[r.t][r.e || 0] : null;
      return `<div class="rst" title="Pedras sombrias do refino da propriedade principal (T${r.t + 1})"><span>Pedras gastas <b>${fmtI(spent)}</b></span><span>${nx == null ? 'refino máximo' : 'próximo + <b>' + fmtI(nx) + '</b>'}</span></div>`; })() : '';
    return `<div class="rcard${rc}" data-rs="${sh.id}">
      <div class="rh"><svg class="rico" viewBox="0 0 48 48" aria-hidden="true">${sh.pts}</svg><b>${sh.name}</b><span class="rbadge">${r.t != null ? 'T' + (r.t + 1) : ''}${r.t != null && r.r != null ? ' · ' : ''}${r.r != null ? RUNE_RARITY[r.r] : ''}</span></div>
      <div class="rfld"><span class="rlab">Tier</span><div class="rseg t5" role="group" aria-label="Tier">${[0, 1, 2, 3, 4].map(i => `<button data-rt="${sh.id}:${i}" aria-pressed="${r.t === i}">T${i + 1}</button>`).join('')}</div></div>
      <div class="rfld"><span class="rlab">Raridade</span><div class="rseg r4" role="group" aria-label="Raridade">${RUNE_RARITY.map((n, i) => `<button class="q${i}" data-rr="${sh.id}:${i}" aria-pressed="${r.r === i}">${n}</button>`).join('')}</div></div>
      <div class="rfld two"><label><span class="rlab">Principal</span><select data-rp aria-label="${sh.name}: propriedade principal"><option value="">—</option>${sh.stats.map(k => opt(k, k, r.p)).join('')}</select></label>
        <label class="sm"><span class="rlab">Refino</span><select data-re aria-label="Refino" ${r.p ? '' : 'disabled'}>${RUNE_E1.map((m, i) => opt(i, '+' + i, r.e || 0)).join('')}</select></label></div>
      <div class="rfld two"><label><span class="rlab">Secundária</span><select data-rsec aria-label="${sh.name}: propriedade secundária" ${r.p ? '' : 'disabled'}><option value="">—</option>${sec.map(k => opt(k, k, r.s)).join('')}</select></label>
        <label class="sm"><span class="rlab">2º refino</span><select data-re2 aria-label="Segundo refino" ${r.s ? '' : 'disabled'}>${[0, 1, 2].map(i => opt(i, i, r.e2 || 0)).join('')}</select></label></div>
      <div class="rres">${c ? runeLine(c.p, 'Principal') + (c.s ? runeLine(c.s, 'Secundária') : '<div class="rln dim"><span class="rk">Secundária</span><span>—</span></div>') : '<p class="rhint">Escolha tier, raridade e a propriedade principal para ver os valores.</p>'}</div>
      ${stones}</div>`;
  }
  function runeTotals(st) {
    const tot = {};
    for (const sh of RUNE_SHAPES) { const c = runeCalc((st.runes || {})[sh.id]); if (c) for (const o of [c.p, c.s]) if (o) tot[o.k] = (tot[o.k] || 0) + o.v; }
    const ks = Object.keys(tot);
    return `<div class="rtot"><span class="rtl">Total das runas</span>${ks.length ? ks.map(k => `<span class="rchip"><i>${esc(k)}</i><b>${fmtRune(k, tot[k])}</b></span>`).join('') : '<span class="rempty">Nenhuma rune completa ainda</span>'}</div>`;
  }
  function runesHTML(st) {
    return `<div class="rn"><div class="rcards">${RUNE_SHAPES.map(sh => runeCard(sh, st)).join('')}</div><div id="rtot">${runeTotals(st)}</div></div>`;
  }
  function runeOf(sid) {
    const st = S.chars[curChar]; st.runes = st.runes || {};
    return st.runes[sid] || (st.runes[sid] = { t: null, r: null, p: '', e: 0, s: '', e2: 0 });
  }
  function runeRedraw(sid, focusSel) {
    const st = S.chars[curChar], sh = RUNE_SHAPES.find(q => q.id === sid), r = st.runes[sid];
    if (r && r.t == null && r.r == null && !r.p && !r.s) delete st.runes[sid];
    save();
    const el = $(`.rcard[data-rs="${sid}"]`); if (el) el.outerHTML = runeCard(sh, st);
    $('#rtot').innerHTML = runeTotals(st);
    const tb = $('#tab-rn small'); if (tb) tb.textContent = runeCount(st) + '/5';
    if (focusSel) $(`.rcard[data-rs="${sid}"] ${focusSel}`)?.focus();
  }
  $('#cdlg').addEventListener('click', e => {
    const T = e.target, tb = T.closest('[data-ctab]');
    if (tb) { if (tb.dataset.ctab !== curTab) { curTab = tb.dataset.ctab; renderChar(); $(`#tab-${curTab}`)?.focus(); } return; }
    const rt = T.closest('[data-rt]'), rr = T.closest('[data-rr]');
    if (rt) { const [sid, i] = rt.dataset.rt.split(':'), r = runeOf(sid); r.t = r.t === +i ? null : +i; runeRedraw(sid, `[data-rt="${sid}:${i}"]`); }
    else if (rr) { const [sid, i] = rr.dataset.rr.split(':'), r = runeOf(sid); r.r = r.r === +i ? null : +i; runeRedraw(sid, `[data-rr="${sid}:${i}"]`); }
  });
  $('#cdlg').addEventListener('change', e => {
    const t = e.target, card = t.closest('.rcard'); if (!card) return;
    const sid = card.dataset.rs, r = runeOf(sid);
    if (t.matches('[data-rp]')) { r.p = t.value; if (!r.p) { r.e = 0; r.s = ''; r.e2 = 0; } else if (r.s === r.p) { r.s = ''; r.e2 = 0; } runeRedraw(sid, '[data-rp]'); }
    else if (t.matches('[data-re]')) { r.e = clamp(+t.value || 0, 0, 10); runeRedraw(sid, '[data-re]'); }
    else if (t.matches('[data-rsec]')) { r.s = t.value; if (!r.s) r.e2 = 0; runeRedraw(sid, '[data-rsec]'); }
    else if (t.matches('[data-re2]')) { r.e2 = clamp(+t.value || 0, 0, 2); runeRedraw(sid, '[data-re2]'); }
  });

  function gearOf(sid) { const st = S.chars[curChar]; return st.gear[sid] || (st.gear[sid] = { n: '', l: 0, v: {} }); }
  function gearPrune(sid) { const st = S.chars[curChar], g = st.gear[sid]; if (g && !g.n && !g.l && !Object.keys(g.v || {}).length) delete st.gear[sid]; }
  function refreshCharSub() {
    const st = S.chars[curChar], el = $('#csub'); if (el) el.textContent = `${clsName(curChar)} · Lv. ${st.level}${st.awk ? ' · D' + st.awk : ''}`;
  }
  $('#cdlg').addEventListener('click', e => {
    const fb = e.target.closest('[data-fxt]'), fo = fb && fb.closest('.vc');
    $$('.vc.fxo', $('#cdlg')).forEach(x => { if (x !== fo) x.classList.remove('fxo'); });
    if (fb) { fo.classList.toggle('fxo'); return; }
    const t = e.target;
    if (t.closest('#cswitch')) { setAttrMenu(false); setSwitch($('#cmenu').hidden); return; }
    if (t.id === 'conly') { onlyOn = t.checked; filterSwitch(); return; }
    const pk = t.closest('[data-pick]');
    if (pk) { curChar = pk.dataset.pick; renderChar(); $('#cswitch')?.focus(); return; }
    if (!t.closest('.cwho')) setSwitch(false);
    if (t.closest('#partBtn')) { setSwitch(false); setAttrMenu(false); setPartMenu($('#partMenu').hidden); return; }
    if (t.closest('[data-partall]')) { S.eqItems = {}; afterEqChange(); return; }
    const fcb = t.closest('[data-sfocus]');
    if (fcb) { setPartMenu(false); const id = fcb.dataset.sfocus, only = visSlots().length === 1 && !S.eqItems[id]; S.eqItems = {}; if (!only) for (const x of S.slots) if (x.id !== id) S.eqItems[x.id] = true; afterEqChange(); $(`[data-sfocus="${id}"]`)?.focus(); return; }
    if (!t.closest('.partwrap')) setPartMenu(false);
    if (t.closest('#attrBtn')) { setSwitch(false); setPartMenu(false); setAttrMenu($('#attrMenu').hidden); return; }
    const aa = t.closest('[data-attrall]');
    if (aa) {
      const st = S.chars[curChar];
      if (aa.dataset.attrall === 'show') { st.hideAttr = {}; save(); $('#attrMenu').innerHTML = attrMenuHTML(st); refreshEq(); }
      else { CHARS.forEach(c => { S.chars[c.id].hideAttr = { ...st.hideAttr }; }); save(); toast('Seleção aplicada a todos os personagens'); }
      return;
    }
    if (!t.closest('.attrwrap')) setAttrMenu(false);
    if (t.closest('#cclose')) { closeChar(); return; }
    const ls = t.closest('[data-lstep]');
    if (ls) { const st = S.chars[curChar]; st.level = clamp(st.level + +ls.dataset.lstep, 1, 90); $('#cLvl').value = st.level; save(); return; }
    const a = t.closest('[data-cawk]');
    if (a) { S.chars[curChar].awk = +a.dataset.cawk; save(); renderChar(); $(`[data-cawk="${a.dataset.cawk}"]`)?.focus(); }
  });
  // Enter vai para o próximo valor (Shift+Enter volta); ao focar, o número fica selecionado para sobrescrever
  $('#cdlg').addEventListener('input', e => { if (e.target.id === 'cfind') filterSwitch(); });
  $('#cdlg').addEventListener('keydown', e => {
    if (e.target.id === 'cfind' && e.key === 'Enter') { e.preventDefault(); const f = $$('.cmi', $('#cmenu')).find(b => !b.hidden); if (f) f.click(); return; }
    if (e.key !== 'Enter' || !e.target.matches?.('[data-gv],[data-gl]')) return;
    e.preventDefault();
    const all = $$('[data-gv],[data-gl]', $('#cdlg')), i = all.indexOf(e.target), n = all[i + (e.shiftKey ? -1 : 1)];
    if (n) n.focus();
  });
  $('#cdlg').addEventListener('focusin', e => { const t = e.target; if (t.dataset?.pm) t.value = t.value.replace('%', ''); if (t.matches?.('input[type=number],[data-gv]')) setTimeout(() => t.select(), 0); });
  $('#cdlg').addEventListener('input', e => {
    const t = e.target, st = S.chars[curChar]; if (!st) return;
    if (t.dataset.cnote !== undefined) { st.note = t.value.slice(0, 600); save(); return; }
    const card = t.closest('.vc');
    if (card) {
      const sid = card.dataset.s, g = gearOf(sid);
      if (t.dataset.gl !== undefined) g.l = clamp(parseInt(t.value, 10) || 0, 0, 18);
      else if (t.dataset.gv !== undefined) {
        sanitize(t);
        const k = t.dataset.gv, x = limitVal(card.dataset.s, k, readVal(t.value));
        g.v = g.v || {}; if (x) g.v[k] = x; else delete g.v[k];
        updCard(card);
      } else return;
      save();
    }
  });
  $('#cdlg').addEventListener('change', e => {
    const t = e.target, st = S.chars[curChar]; if (!st) return;
    if (t.dataset.clvl !== undefined) { st.level = clamp(parseInt(t.value, 10) || st.level, 1, 90); t.value = st.level; save(); refreshCharSub(); }
    if (t.dataset.ccls !== undefined) { st.cls = +t.value; save(); refreshCharSub(); }
    if (t.dataset.cact !== undefined) { st.on = t.checked; save(); }
    if (t.dataset.gv !== undefined) { const c = t.closest('.vc'), x = limitVal(c.dataset.s, t.dataset.gv, readVal(t.value)); t.value = maskVal(x, !!t.dataset.pm); gearOf(c.dataset.s).v = Object.assign(gearOf(c.dataset.s).v || {}, x ? { [t.dataset.gv]: x } : {}); if (!x) delete gearOf(c.dataset.s).v[t.dataset.gv]; updCard(c); save(); }
    if (t.dataset.pitem !== undefined) {
      if (t.checked) delete S.eqItems[t.dataset.pitem]; else if (visSlots().length > 1) S.eqItems[t.dataset.pitem] = true; else t.checked = true;   // sempre sobra um item visível
      afterEqChange(); return;
    }
    if (t.dataset.pgrp !== undefined) {
      const l = S.slots.filter(x => x.grp === t.dataset.pgrp);
      if (t.checked) l.forEach(x => delete S.eqItems[x.id]); else if (visSlots().some(x => x.grp !== t.dataset.pgrp)) l.forEach(x => { S.eqItems[x.id] = true; }); else t.checked = true;
      afterEqChange(); return;
    }
    if (t.dataset.attr !== undefined) {
      const h = st.hideAttr = st.hideAttr || {}; if (t.checked) delete h[t.dataset.attr]; else h[t.dataset.attr] = true;
      save(); refreshEq(); return;
    }
    if (t.dataset.gs !== undefined) {
      const cd = t.closest('.vc'), sid = cd.dataset.s; gearOf(sid).n = t.value; t.classList.toggle('on', !!t.value); save();
      if (FIXED[sid]) { const sl = S.slots.find(q => q.id === sid); cd.outerHTML = slotHTML(sl, st); $(`.vc[data-s="${sid}"] [data-gs]`)?.focus(); }
      updTotals(); fitEq();
    }
    if (t.dataset.gl !== undefined) { t.value = t.value === '' ? '' : clamp(parseInt(t.value, 10) || 0, 0, 18); }
    if (t.closest('.vc')) gearPrune(t.closest('.vc').dataset.s);
  });

  // Ajusta a altura das linhas para os 25 personagens caberem na janela (sem rolagem, se possível)
  // o cabeçalho de cada aba acompanha a largura do conteúdo centralizado
  function alignHead() {
    const v = $('#view'); if (!v) return;
    const tops = [...v.querySelectorAll(':scope > .head, :scope > .mtabs, :scope > .ifb')];
    tops.forEach(el => { el.style.maxWidth = ''; });
    if (matchMedia('(max-width: 760px)').matches) return;
    const boxes = [...v.querySelectorAll('.dual > .dp, :scope > .card.fill, .idual > .card, :scope > .bllist')].map(e => e.getBoundingClientRect()).filter(r => r.width);
    if (!boxes.length) return;
    const w = Math.max(...boxes.map(r => r.right)) - Math.min(...boxes.map(r => r.left));
    // mínimo de 1000 px: com uma tabela estreita o resumo e os botões quebravam em duas linhas e empurravam a tela para baixo
    tops.forEach(el => { el.style.maxWidth = Math.ceil(Math.max(w, 1000)) + 'px'; });
  }
  function fit() {
    requestAnimationFrame(alignHead);
    for (const box of document.querySelectorAll('#tbl, .dtbl')) {
      const t = box.querySelector('table');
      if (t) {
        const n = Math.max(+box.style.getPropertyValue('--n') || 25, 1);
        const fixed = t.tHead.offsetHeight + (t.tFoot ? t.tFoot.offsetHeight : 0);
        box.style.setProperty('--rh', clamp(Math.floor((box.clientHeight - fixed) / n), 20, 46) + 'px');
      }
    }
  }
  addEventListener('resize', () => { if (route === 'missoes' && $('#view .head')) { const d = wantDual(); if (d !== !!$('#view > .dual')) renderTable(); else fit(); } else fit(); });
  // roda do mouse não altera campos numéricos (evita mudar valores sem querer ao rolar a janela)
  document.addEventListener('wheel', () => { const a = document.activeElement; if (a && a.type === 'number') a.blur(); }, { passive: true });

  function updateSub() {
    const el = $('#sub'); if (!el) return;
    if ($('#view > .dual')) { el.innerHTML = `<span class="sumbar">${sumBarHTML()}</span>`; document.querySelectorAll('[data-dsub]').forEach(x => { x.textContent = 'reinicia em ' + subText(x.dataset.dsub).split('reinicia em ')[1]; }); return; }
    el.innerHTML = `<span class="sumbar">${sumBarHTML()}</span><span class="rst" title="${esc(subText(scope).split('reinicia em ')[1])}"> · reinicia em ${esc(fmtRemaining(nextReset(scope) - new Date()))}</span>`;
  }

  // ---------- Blacklist: jogadores que ficam ausentes ou não ajudam na partida ----------
  let blQ = '';
  const blNorm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function renderBlacklist() {
    $('#view').innerHTML = `
      <div class="head">
        <div><h1>Blacklist</h1><p id="blCount"></p></div>
        <div class="right"><input id="blSearch" class="blsearch" type="search" placeholder="Buscar nome…" aria-label="Buscar na blacklist" value="${esc(blQ)}"></div>
      </div>
      <form class="card blform" id="blForm" autocomplete="off">
        <label class="blf nick"><span>Nome do jogador</span><input id="blNick" type="text" maxlength="32" required placeholder="Nick no jogo"></label>
        <label class="blf"><span>Motivo</span><select id="blWhy">${Object.entries(BL_WHY).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="blf note"><span>Observação (opcional)</span><input id="blNote" type="text" maxlength="120" placeholder="Ex.: saiu no meio da V4"></label>
        <button class="btn primary" type="submit">Adicionar</button>
      </form>
      <div class="card bllist" id="blList"></div>`;
    renderBlList();
  }
  function renderBlList() {
    const el = $('#blList'); if (!el) return;
    const total = S.blacklist.length, q = blNorm(blQ.trim()), list = S.blacklist.filter(e => !q || blNorm(e.nick + ' ' + e.note).includes(q));
    $('#blCount').textContent = total ? `${total} jogador${total > 1 ? 'es' : ''} na lista` : 'Jogadores que ficam ausentes ou não ajudam na partida';
    el.innerHTML = !list.length ? `<div class="empty">${total ? 'Nenhum nome encontrado.' : 'A lista está vazia. Adicione o primeiro nome acima.'}</div>`
      : `<table class="bltab"><thead><tr><th scope="col">Jogador</th><th scope="col">Motivo</th><th scope="col">Observação</th><th scope="col">Vezes</th><th scope="col">Desde</th><th scope="col"><span class="sr">Ações</span></th></tr></thead><tbody>${list.map(e => `<tr>
        <td class="blnick">${esc(e.nick)}</td><td><span class="blwhy ${e.why}">${BL_WHY[e.why]}</span></td><td class="blnote">${esc(e.note) || '—'}</td>
        <td><button type="button" class="btn small" data-blplus="${esc(e.id)}" title="Aconteceu de novo: somar 1" aria-label="Somar uma ocorrência de ${esc(e.nick)}">${e.n}× +</button></td>
        <td>${e.ts ? new Date(e.ts).toLocaleDateString('pt-BR') : '—'}</td>
        <td><button type="button" class="btn small ghost" data-bldel="${esc(e.id)}" aria-label="Remover ${esc(e.nick)}">Remover</button></td></tr>`).join('')}</tbody></table>`;
  }
  function blChange(msg, fn) {
    const snap = JSON.stringify(S.blacklist);
    fn(); save(); renderBlList();
    toast(msg, () => { S.blacklist = JSON.parse(snap); save(); renderBlList(); });
  }
  document.addEventListener('submit', e => {
    if (e.target.id !== 'blForm') return;
    e.preventDefault();
    const nick = $('#blNick').value.trim().slice(0, 32), why = $('#blWhy').value, note = $('#blNote').value.trim().slice(0, 120);
    if (!nick) return $('#blNick').focus();
    const old = S.blacklist.find(x => blNorm(x.nick) === blNorm(nick));
    if (!old && S.blacklist.length >= BL_MAX) return toast(`A lista chegou ao limite de ${BL_MAX} nomes.`);
    blChange(old ? `${old.nick} já estava na lista: agora ${old.n + 1}×` : `${nick} adicionado à blacklist`, () => {
      if (old) { old.n = Math.min(999, old.n + 1); old.why = why; if (note) old.note = note; S.blacklist = [old, ...S.blacklist.filter(x => x !== old)]; }
      else S.blacklist.unshift({ id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nick, why, note, n: 1, ts: Date.now() });
    });
    e.target.reset(); $('#blWhy').value = why; $('#blNick').focus();
  });
  document.addEventListener('input', e => { if (e.target.id === 'blSearch') { blQ = e.target.value; renderBlList(); } });
  document.addEventListener('click', e => {
    const plus = e.target.closest('[data-blplus]'), del = e.target.closest('[data-bldel]'); if (!plus && !del) return;
    const x = S.blacklist.find(b => b.id === (plus ? plus.dataset.blplus : del.dataset.bldel)); if (!x) return;
    if (plus) blChange(`${x.nick}: ${x.n + 1}×`, () => { x.n = Math.min(999, x.n + 1); });
    else blChange(`${x.nick} removido da blacklist`, () => { S.blacklist = S.blacklist.filter(b => b !== x); });
  });

  // ---------- Ordem dos personagens ----------
  function moveBefore(id, targetId, after) {
    if (id === targetId) return;
    const o = S.order.filter(x => x !== id);
    const i = o.indexOf(targetId); if (i < 0) return;
    o.splice(after ? i + 1 : i, 0, id);
    S.order = o; save();
  }
  function moveStep(id, dir, activeOnly) {
    const list = activeOnly ? activeChars().map(c => c.id) : S.order.slice();
    const i = list.indexOf(id), n = list[i + dir];
    if (i < 0 || !n) return false;
    const a = S.order.indexOf(id), b = S.order.indexOf(n);
    [S.order[a], S.order[b]] = [S.order[b], S.order[a]]; save();
    return true;
  }
  let dragId = null;
  function clearDrop() { document.querySelectorAll('.drop-before,.drop-after,.dragging').forEach(r => r.classList.remove('drop-before', 'drop-after', 'dragging')); }

  const scOf = el => el?.closest?.('[data-sc]')?.dataset.sc || scope;
  // ---------- Tooltip ----------
  const tip = $('#tip');
  function showTip(th) {
    const sc = scOf(th), t = S.tasks[sc].find(x => x.id === th.dataset.task); if (!t) return;
    const pend = activeChars().filter(c => !isComplete(sc, t.id, c.id));
    tip.innerHTML = `<h4>${esc(tname(t))} — ${pend.length ? `${pend.length} pendente${pend.length > 1 ? 's' : ''}` : 'tudo concluído'}</h4>` +
      (pend.length ? `<div class="list">${pend.map(c => `<span class="chip">${avatar(c)}${esc(c.name)}</span>`).join('')}</div>` : '<span class="muted">Ninguém com recompensa pendente.</span>');
    tip.style.display = 'block';
    const r = th.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
    tip.style.top = (r.bottom + 8) + 'px';
  }
  const hideTip = () => { tip.style.display = 'none'; };

  // ---------- Toast ----------
  let toastT;
  function toast(msg, undo) {
    const t = $('#toast'); t.textContent = '';
    const m = document.createElement('span'); m.textContent = msg; t.append(m);
    if (undo) {
      const b = document.createElement('button'); b.className = 'tundo'; b.textContent = 'Desfazer';
      b.onclick = () => { undo(); t.style.display = 'none'; }; t.append(b);
    }
    t.style.display = 'flex';
    clearTimeout(toastT); toastT = setTimeout(() => { t.style.display = 'none'; }, undo ? 6000 : 2200);
  }
  // guarda o estado das marcações para permitir "Desfazer" em ações em lote
  function withUndo(msg, fn, sc = scope) {
    const snap = JSON.stringify(S.done[sc].map), snapR = JSON.stringify([S.items, S.mlog]);
    fn(); save(); renderTable();
    toast(msg, () => { S.done[sc].map = JSON.parse(snap); [S.items, S.mlog] = JSON.parse(snapR); save(); renderTable(); });
  }

  // ---------- Janela de confirmação própria (substitui confirm/prompt do navegador) ----------
  // askDialog({ title, text, ok, cancel, danger, input: { label, placeholder, value, max } }) → true/false (ou texto digitado / null com input)
  function askDialog(o) {
    return new Promise(resolve => {
      const prev = document.activeElement, bg = document.createElement('div');
      bg.className = 'modal-bg open cfm'; bg.style.zIndex = 80;
      bg.innerHTML = `<div class="cmodal cfmbox" role="alertdialog" aria-modal="true" aria-labelledby="cfmT" aria-describedby="cfmD">
        <div class="cfmh"><span class="cfmi${o.danger ? ' danger' : ''}" aria-hidden="true">${o.danger ? '!' : '?'}</span><h3 id="cfmT">${esc(o.title || 'Confirmar')}</h3></div>
        <p id="cfmD" class="cfmt">${esc(o.text || '')}</p>
        ${o.input ? `<label class="cfmin"><span>${esc(o.input.label || '')}</span><input type="text" id="cfmIn" maxlength="${o.input.max || 60}" placeholder="${esc(o.input.placeholder || '')}" value="${esc(o.input.value || '')}" autocomplete="off"></label>` : ''}
        <div class="cfma"><button type="button" class="btn ghost" data-cno>${esc(o.cancel || 'Cancelar')}</button><button type="button" class="btn ${o.danger ? 'danger' : 'primary'}" data-cyes>${esc(o.ok || 'Confirmar')}</button></div></div>`;
      document.body.appendChild(bg);
      const yes = bg.querySelector('[data-cyes]'), no = bg.querySelector('[data-cno]'), inp = bg.querySelector('#cfmIn');
      const done = v => { bg.remove(); try { prev?.focus?.(); } catch (_) {} resolve(v); };
      const accept = () => done(o.input ? inp.value.trim() : true), cancel = () => done(o.input ? null : false);
      bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-cno]')) cancel(); else if (e.target.closest('[data-cyes]')) accept(); });
      bg.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); cancel(); }
        else if (e.key === 'Enter' && (inp || e.target === yes)) { e.preventDefault(); accept(); }
        else if (e.key === 'Tab') { const f = [...bg.querySelectorAll('input,button')], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
      });
      (inp || (o.danger ? no : yes)).focus(); inp?.select();
    });
  }
  window.GCConfirm = o => askDialog(o);
  const askClear = sc => askDialog({ title: `Desmarcar ${sc === 'weekly' ? 'semanais' : 'diárias'}?`, text: `Isso desmarca TODAS as missões ${sc === 'weekly' ? 'semanais' : 'diárias'} de todos os personagens.\n\nVocê poderá desfazer logo em seguida.`, ok: 'Desmarcar tudo', danger: true });

  // ---------- Eventos da tela principal ----------
  document.addEventListener('click', e => {
    const T = e.target;
    if (colsOpen && !T.closest('.colswrap')) { colsOpen = false; renderCols(); }
    if (pcolsOpen && !T.closest('.pcw')) { pcolsOpen = null; document.querySelectorAll('.pcw .colsmenu.open').forEach(m => m.classList.remove('open')); }
    const pc = T.closest('[data-pcols]');
    if (pc) { pcolsOpen = pcolsOpen === pc.dataset.pcols ? null : pc.dataset.pcols; renderTable(); return; }
    const ms = T.closest('[data-msort]');
    if (ms) { mapSort = ms.dataset.msort; renderMap(); return; }
    const cv = T.closest('[data-cview]');
    if (cv) { S.charView = cv.dataset.cview; save(); renderChars(); return; }
    const op = T.closest('[data-open]');
    if (op) { openChar(op.dataset.open); return; }
    const nav = T.closest('[data-route]');
    if (nav) { go(nav.dataset.route); return; }
    if (T.closest('#colsBtn')) { colsOpen = !colsOpen; renderCols(); return; }
    const sb = T.closest('[data-scope]');
    if (sb) { scope = sb.dataset.scope; renderTable(); return; }
    if (T.closest('[data-onlypend]')) { onlyPend = !onlyPend; renderTable(); return; }
    const rc = T.closest('[data-rc]');
    if (rc) { const sc = scOf(rc); if (lpFired) { lpFired = false; return; } rwAction(sc, rc.dataset.t, rc.dataset.c, 'go', rc.dataset.f || curFloor(rc.dataset.t)); return; }
    const cell = T.closest('.cell');
    if (cell) { const sc = scOf(cell); setDone(sc, cell.dataset.t, cell.dataset.c, !isDone(sc, cell.dataset.t, cell.dataset.c)); save(); renderTable(); return; }
    const th = T.closest('th.task');
    if (th) { hideTip(); if (S.missionRewards[th.dataset.task]) { const r = th.getBoundingClientRect(); openColPop(th, r.left, r.bottom + 4); } else toggleColumn(th.dataset.task, scOf(th)); return; }
    const solo = T.closest('[data-solo]');
    if (solo) { const sc = scOf(solo); for (const t of liveTasks(sc)) { if (t.id !== solo.dataset.solo) S.hidden[t.id] = true; else delete S.hidden[t.id]; } save(); renderTable(); return; }
    if (T.closest('[data-showall]')) { for (const t of S.tasks[scOf(T)]) delete S.hidden[t.id]; save(); renderTable(); return; }
    const pv = T.closest('[data-pvis]'), ph = T.closest('[data-pvhide]');
    if (pv || ph) {
      const k = (pv || ph).dataset.pvis || (pv || ph).dataset.pvhide, o = k === 'weekly' ? 'daily' : 'weekly';
      if (!S.paneHide) S.paneHide = {};
      if (S.paneHide[k] && pv) delete S.paneHide[k]; else if (!S.paneHide[o]) S.paneHide[k] = true;   // sempre sobra um painel
      save(); renderTable(); return;
    }
    const dc = T.closest('[data-dclear]');
    if (dc) { const sc = dc.dataset.dclear; askClear(sc).then(ok => { if (ok) withUndo(`${sc === 'weekly' ? 'Semanais' : 'Diárias'} limpas`, () => { S.done[sc].map = {}; }, sc); }); return; }
    const sa = T.closest('[data-setawk]');
    if (sa) { const [id, n] = sa.dataset.setawk.split(':'); S.chars[id].awk = +n; save(); renderChars(); $(`[data-setawk="${id}:${n}"]`)?.focus(); return; }
    if (T.id === 'clearAll') { const sc = scope; askClear(sc).then(ok => { if (ok) withUndo('Marcações do período limpas', () => { S.done[sc].map = {}; }, sc); }); return; }
    const row = T.closest('[data-row]');
    if (row) {
      const sc = scOf(row), id = row.dataset.row, ts = liveTasks(sc).filter(t => !isHidden(t.id)), allDone = ts.every(t => isDone(sc, t.id, id));
      const nm = BYID[id].name, per = sc === 'weekly' ? 'semanais' : 'diárias';
      askDialog({ title: allDone ? `Desmarcar ${nm}?` : `Marcar ${nm}?`, text: allDone ? `Isso desmarca todas as missões ${per} visíveis de ${nm}.\n\nVocê poderá desfazer logo em seguida.` : `Isso marca todas as missões ${per} visíveis de ${nm} como concluídas.\n\nVocê poderá desfazer logo em seguida.`, ok: allDone ? 'Desmarcar tudo' : 'Marcar tudo', danger: allDone })
        .then(ok => { if (ok) withUndo(`${nm}: ${allDone ? 'desmarcado' : 'tudo marcado'}`, () => ts.forEach(t => setDone(sc, t.id, id, !allDone)), sc); }); return;
    }
    if (T.closest('#openSettings')) openSettings();
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.colt) { const k = t.dataset.colt; t.checked ? delete S.hidden[k] : (S.hidden[k] = true); save(); renderTable(); $(`[data-colt="${k}"]`)?.focus(); return; }
    if (t.dataset.cls) { S.chars[t.dataset.cls].cls = +t.value; save(); return; }
    if (t.dataset.level) {
      const id = t.dataset.level; S.chars[id].level = clamp(parseInt(t.value, 10) || S.chars[id].level, 1, 90);
      t.value = S.chars[id].level; save(); $('#tbl tfoot tr').innerHTML = charsFoot(); return;
    }
    if (t.dataset.active) {
      S.chars[t.dataset.active].on = t.checked; save(); t.closest('tr').classList.toggle('off', !t.checked); $('#tbl tfoot tr').innerHTML = charsFoot();
    }
  });
  document.addEventListener('mouseover', e => { const th = e.target.closest('th.task'); if (th) showTip(th); });
  document.addEventListener('mouseout', e => { if (e.target.closest('th.task')) hideTip(); });
  document.addEventListener('focusin', e => { const th = e.target.closest('th.task'); if (th) showTip(th); });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('keydown', e => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && $('#cdlg').classList.contains('open') && !$('#modal').classList.contains('open')) {
      e.preventDefault(); stepChar(e.key === 'ArrowRight' ? 1 : -1); return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.ccard')) { e.preventDefault(); openChar(e.target.dataset.open); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('th.task')) { e.preventDefault(); toggleColumn(e.target.dataset.task, scOf(e.target)); }
    if (e.key === 'Escape' && $('#hdlg')?.classList.contains('open')) { closeHist(); return; }
    if (e.key === 'Escape' && $('#odlg')?.classList.contains('open')) { closeOrder(); return; }
    if (e.key === 'Escape') {
      if ($('#cdlg').classList.contains('open')) { const cm = $('#cmenu'), am = $('#attrMenu'), pm = $('#partMenu'); if (cm && !cm.hidden) { setSwitch(false); $('#cswitch').focus(); } else if (pm && !pm.hidden) { setPartMenu(false); $('#partBtn').focus(); } else if (am && !am.hidden) { setAttrMenu(false); $('#attrBtn').focus(); } else closeChar(); }
      else if ($('#modal').classList.contains('open')) closeSettings();
      else if (pcolsOpen) { pcolsOpen = null; renderTable(); }
      else if (colsOpen) { colsOpen = false; renderCols(); $('#colsBtn')?.focus(); }
    }
    const dlg = [$('#cdlg'), $('#modal')].find(m => m.classList.contains('open'));
    if (e.key === 'Tab' && dlg) {   // mantém o foco dentro da janela aberta
      const f = [...dlg.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea')].filter(x => x.offsetParent);
      if (f.length) {
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !dlg.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
  });

  // ---------- Painel de ordenação (único lugar onde a ordem dos personagens muda) ----------
  const OPRE = [['game', 'Ordem do jogo'], ['alpha', 'Alfabética (A → Z)'], ['level', 'Maior nível'], ['awk', 'Maior despertar'], ['saved', 'Minha ordem padrão']];
  const refreshOrder = () => { if (route === 'itens') renderItems(); else if (route === 'personagens' || route === 'missoes') renderBody(); };
  function orderHTML() {
    const n = S.order.length, rows = Math.ceil(n / 2);
    return `<div class="ohd"><h2 class="otitle" title="Vale para Missões, Personagens e Materiais">Ordem dos personagens <small>arraste ou use ↑ ↓</small></h2><button class="xbtn" data-oclose aria-label="Fechar">&times;</button></div>
      <div class="obody"><div class="otools"><label>Organizar por <select id="oPre">${OPRE.map(([v, t]) => `<option value="${v}"${v === 'saved' && !S.defaultOrder ? ' disabled' : ''}>${t}</option>`).join('')}</select></label>
          <button class="btn small" data-opre>Aplicar critério</button><span class="sp"></span>
          <button class="btn small ghost" data-osave title="Usa a ordem atual como padrão para “Minha ordem padrão”">Salvar como padrão</button></div>
        <div class="olist">${S.order.map((id, i) => { const c = BYID[id]; return `<div class="orow${S.chars[id].on ? '' : ' off'}" draggable="true" data-oid="${id}" title="Arraste para reordenar"><span class="ogrip" aria-hidden="true">${GRIP}</span><span class="opos">${i + 1}</span>${avatar(c)}<span class="onm">${esc(c.name)}<small>${esc(clsName(id))}</small></span>
          <button class="obtn" data-omv="${id}:-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir ${esc(c.name)}">↑</button><button class="obtn" data-omv="${id}:1" ${i === n - 1 ? 'disabled' : ''} aria-label="Descer ${esc(c.name)}">↓</button></div>`; }).join('')}</div></div>`;
  }
  function openOrder() {
    let d = $('#odlg');
    if (!d) { d = document.createElement('div'); d.className = 'modal-bg'; d.id = 'odlg'; d.innerHTML = '<div class="cmodal omodal" role="dialog" aria-modal="true" aria-label="Ordem dos personagens"></div>'; document.body.appendChild(d); }
    d.firstChild.innerHTML = orderHTML(); d.classList.add('open'); d.querySelector('[data-omv]:not(:disabled)')?.focus();
  }
  const closeOrder = () => $('#odlg')?.classList.remove('open');
  function applyPreset(mode) {
    const cur = S.order.slice(), idx = id => cur.indexOf(id), game = CHARS.map(c => c.id);
    const by = { game: () => game, saved: () => (S.defaultOrder || game),
      alpha: () => cur.slice().sort((a, b) => BYID[a].name.localeCompare(BYID[b].name, 'pt-BR')),
      level: () => cur.slice().sort((a, b) => S.chars[b].level - S.chars[a].level || idx(a) - idx(b)),
      awk: () => cur.slice().sort((a, b) => S.chars[b].awk - S.chars[a].awk || idx(a) - idx(b)) };
    S.order = by[mode]().slice(); save();
  }
  // arrastar para reordenar dentro do painel
  let oDrag = null;
  const oClear = () => document.querySelectorAll('.orow.dragging,.orow.drop-before,.orow.drop-after').forEach(x => x.classList.remove('dragging', 'drop-before', 'drop-after'));
  document.addEventListener('dragstart', e => {
    const r = e.target.closest?.('.orow[data-oid]'); if (!r) return;
    oDrag = r.dataset.oid; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', oDrag);
    requestAnimationFrame(() => r.classList.add('dragging'));
  });
  document.addEventListener('dragover', e => {
    if (!oDrag) return; const r = e.target.closest?.('.orow[data-oid]'); if (!r) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const b = r.getBoundingClientRect(), after = e.clientY > b.top + b.height / 2;
    document.querySelectorAll('.orow.drop-before,.orow.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
    if (r.dataset.oid !== oDrag) r.classList.add(after ? 'drop-after' : 'drop-before');
  });
  document.addEventListener('drop', e => {
    if (!oDrag) return; const r = e.target.closest?.('.orow[data-oid]'); if (!r) return;
    e.preventDefault(); const b = r.getBoundingClientRect(), id = oDrag; oDrag = null;
    const list = $('#odlg .olist'), top = list ? list.scrollTop : 0;
    moveBefore(id, r.dataset.oid, e.clientY > b.top + b.height / 2);
    $('#odlg').firstChild.innerHTML = orderHTML(); const l2 = $('#odlg .olist'); if (l2) l2.scrollTop = top; refreshOrder();
  });
  document.addEventListener('dragend', () => { oDrag = null; oClear(); });
  document.addEventListener('click', e => {
    const t = e.target; if (!t.closest) return;
    if (t.closest('[data-oopen]') || t.id === 'oOpen') { openOrder(); return; }
    const d = $('#odlg'); if (!d || !d.classList.contains('open')) return;
    if (t === d || t.closest('[data-oclose]')) { closeOrder(); return; }
    const mv = t.closest('[data-omv]');
    if (mv) { const [id, dir] = mv.dataset.omv.split(':'); if (moveStep(id, +dir, false)) { d.firstChild.innerHTML = orderHTML(); (d.querySelector(`[data-omv="${id}:${dir}"]:not(:disabled)`) || d.querySelector(`[data-omv="${id}:${-dir}"]`))?.focus(); refreshOrder(); } return; }
    if (t.closest('[data-opre]')) { const m = $('#oPre').value; applyPreset(m); d.firstChild.innerHTML = orderHTML(); $('#oPre').value = m; refreshOrder(); toast('Ordem aplicada em todas as telas'); return; }
    if (t.closest('[data-osave]')) { S.defaultOrder = S.order.slice(); save(); d.firstChild.innerHTML = orderHTML(); toast('Ordem atual salva como padrão'); }
  });

  // reordenar colunas de missão arrastando o cabeçalho
  let dragTask = null, dragSc = 'weekly';
  const clearTh = () => document.querySelectorAll('.th-left,.th-right,.th-drag').forEach(x => x.classList.remove('th-left', 'th-right', 'th-drag'));
  document.addEventListener('dragstart', e => {
    const th = e.target.closest?.('th.task'); if (!th) return;
    dragTask = th.dataset.task; dragSc = scOf(th); hideTip();
    e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragTask);
    requestAnimationFrame(() => th.classList.add('th-drag'));
  });
  document.addEventListener('dragover', e => {
    if (!dragTask) return;
    const th = e.target.closest?.('th.task'); if (!th || scOf(th) !== dragSc) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const r = th.getBoundingClientRect(), right = e.clientX > r.left + r.width / 2;
    document.querySelectorAll('.th-left,.th-right').forEach(x => x.classList.remove('th-left', 'th-right'));
    if (th.dataset.task !== dragTask) th.classList.add(right ? 'th-right' : 'th-left');
  });
  document.addEventListener('drop', e => {
    if (!dragTask) return;
    const th = e.target.closest?.('th.task'); if (!th || scOf(th) !== dragSc) return;
    e.preventDefault();
    const r = th.getBoundingClientRect(), list = S.tasks[dragSc].filter(t => t.id !== dragTask), me = S.tasks[dragSc].find(t => t.id === dragTask);
    const i = list.findIndex(t => t.id === th.dataset.task);
    if (me && i >= 0) { list.splice(e.clientX > r.left + r.width / 2 ? i + 1 : i, 0, me); S.tasks[dragSc] = list; save(); }
    dragTask = null; renderTable();
  });
  document.addEventListener('dragend', () => { dragId = null; dragTask = null; clearDrop(); clearTh(); });

  function toggleColumn(tid, sc = scope) {
    const all = activeChars(), allDone = all.every(c => isDone(sc, tid, c.id)), name = S.tasks[sc].find(t => t.id === tid)?.name || '';
    const per = sc === 'weekly' ? 'semanal' : 'diária';
    askDialog({ title: allDone ? `Desmarcar «${name}»?` : `Marcar «${name}»?`, text: allDone ? `Isso desmarca a missão ${per} «${name}» de todos os personagens.\n\nVocê poderá desfazer logo em seguida.` : `Isso marca a missão ${per} «${name}» como concluída para todos os personagens.\n\nVocê poderá desfazer logo em seguida.`, ok: allDone ? 'Desmarcar todos' : 'Marcar todos', danger: allDone })
      .then(ok => { if (ok) withUndo(`${name}: ${allDone ? 'coluna desmarcada' : 'todos marcados'}`, () => all.forEach(c => setDone(sc, tid, c.id, !allDone)), sc); });
  }
  document.addEventListener('mouseover', e => { if (route !== 'missoes') return; const td = e.target.closest('#tbl tbody td'); setHc(td && td.cellIndex > 0 ? td.cellIndex : -1); });

  // ---------- Navegação (#hash simples) ----------
  function go(id) {
    route = MODULES.some(m => m.id === id) ? id : 'missoes';
    if (location.hash !== '#' + route) history.replaceState(null, '', '#' + route);
    renderShell(); renderView();
  }
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && h !== route) go(h); });

  // ---------- Configurações ----------
  const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const ICO = {
    paint: '<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2a10 10 0 000 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4a4.6 4.6 0 004.6-4.6C22 6 17.5 2 12 2z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    sort: '<path d="M3 6h13M3 12h9M3 18h5M17 8v12m0 0l-3-3m3 3l3-3"/>',
    gear: '<path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>',
    save: '<path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2zM17 21v-8H7v8M7 3v5h8"/>',
  };
  const svg = (p, sz = 18) => `<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  let recSlot = null;
  const recSel = () => S.slots.find(x => x.id === recSlot) || S.slots[0];
  function recHTML() {
    const sl = recSel(); if (!sl) return '';
    return `<div class="card2"><h4>Atributos recomendados</h4>
      <p class="note" style="margin-top:0">A lista que aparece em cada item: o usuário só digita o valor atual. A faixa (mín ~ máx) define as cores e o texto entre parênteses.</p>
      <label class="fl" for="recSlot">Espaço</label><select id="recSlot" class="recsel">${S.slots.map(x => `<option value="${esc(x.id)}" ${x.id === sl.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <div class="arows">${sl.rec.map((r, i) => `<div class="arow rec" data-ri="${i}">
        <select data-rf="k" aria-label="Atributo">${(ATTRS.some(o => o.k === r.k) ? ATTRS : ATTRS.concat([{ k: r.k }])).map(o => `<option ${o.k === r.k ? 'selected' : ''}>${esc(o.k)}</option>`).join('')}</select>
        <label class="mini">Mín<input type="number" step="any" data-rf="lo" value="${r.lo}"></label>
        <label class="mini">Máx<input type="number" step="any" data-rf="hi" value="${r.hi}"></label>
        <label class="pct" title="O valor é uma porcentagem"><input type="checkbox" data-rf="p" ${r.p ? 'checked' : ''}>%</label>
        <button class="ib danger" data-rdel="${i}" aria-label="Remover atributo" title="Remover">${TRASH}</button></div>`).join('')}</div>
      ${sl.rec.length < 12 ? `<div class="addrow"><select id="rNew" aria-label="Novo atributo">${ATTRS.map(o => `<option>${esc(o.k)}</option>`).join('')}<option value="__c">Outro (nome livre)…</option></select><button class="addbtn" data-radd>+ Adicionar</button></div>` : ''}
      <button class="addbtn" data-rcopy>Copiar esta lista para o mesmo grupo</button></div>`;
  }
  const UP = svg('<path d="M18 15l-6-6-6 6"/>', 16), DOWN = svg('<path d="M6 9l6 6 6-6"/>', 16);
  const TRASH = svg('<path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m4 5v6m6-6v6"/>', 16);
  const STABS = [
    { id: 'visual', label: 'Aparência', icon: ICO.paint, title: 'Aparência' },
    { id: 'reset', label: 'Reset do servidor', icon: ICO.clock, title: 'Reset do servidor' },
    { id: 'missoes', label: 'Missões', icon: ICO.list, title: 'Missões' },
    { id: 'equip', label: 'Equipamentos', icon: ICO.gear, title: 'Equipamentos' },
    { id: 'ordem', label: 'Ordem dos personagens', icon: ICO.sort, title: 'Ordem dos personagens' },
    { id: 'backup', label: 'Backup e dados', icon: ICO.save, title: 'Backup e dados' },
  ];
  let stab = 'visual', oPick = 'game';
  const THEMES = [
    ['aurora', 'Aurora', 'Violeta com âmbar', '#100e1c', '#1d1a33', '#f5b942'],
    ['noite', 'Noite', 'Azul com dourado', '#0b1226', '#142046', '#f5a623'],
    ['floresta', 'Floresta', 'Verde com ouro', '#0a1511', '#14291f', '#e7c65a'],
  ];
  const TZ_NAMES = { '-8': 'Califórnia', '-5': 'Nova York', '-3': 'Brasília', 0: 'UTC / Londres', 1: 'Europa Central', 3: 'Moscou', 8: 'China / Singapura', 9: 'Coreia / Japão' };
  const tzOptions = () => `<option value="local" ${S.reset.tz === 'local' ? 'selected' : ''}>Horário do meu computador</option>` +
    Array.from({ length: 27 }, (_, i) => i - 12).map(h => {
      const lbl = `UTC${h < 0 ? '−' : '+'}${Math.abs(h)}${TZ_NAMES[h] ? ' · ' + TZ_NAMES[h] : ''}`;
      return `<option value="${h * 60}" ${S.reset.tz === h * 60 ? 'selected' : ''}>${lbl}</option>`;
    }).join('');
  const pad2 = n => String(n).padStart(2, '0');

  function openSettings() { $('#modal').classList.add('open'); renderSettings(); $('#closeModal').focus(); }
  // O modal só fecha pelo botão ✕ ou pela tecla Esc (clicar fora não fecha, para não perder o foco sem querer)
  function closeSettings() {
    const m = $('#modal'); if (!m.classList.contains('open')) return;
    m.classList.remove('open'); renderShell(); renderView(); $('#openSettings')?.focus();
  }

  function resetPreviewHTML() {
    const row = (lbl, sc) => `<div class="pv"><span>${lbl}</span><b>${fmtWhen(nextReset(sc))}</b><em>em ${fmtRemaining(nextReset(sc) - new Date())}</em></div>`;
    return row('Próximo reset diário', 'daily') + row('Próximo reset semanal', 'weekly');
  }

  const rselHTML = t => t.rotOpts.map(o => `<button class="rchip ${o === t.rotSel ? 'on' : ''}" data-rsel="${esc(o)}" aria-pressed="${o === t.rotSel}">${esc(o)}</button>`).join('');
  function taskRow(sc, t, i, n) {
    const id = esc(t.id), key = `${sc}:${id}`, rot = !!t.rotOpts;
    return `<div class="trow ${rot ? 'is-rot' : ''}">
      <div class="tmv"><button class="ib" data-tmove="${sc}:${id}:-1" aria-label="Subir ${esc(t.name)}" title="Subir" ${i === 0 ? 'disabled' : ''}>${UP}</button><button class="ib" data-tmove="${sc}:${id}:1" aria-label="Descer ${esc(t.name)}" title="Descer" ${i === n - 1 ? 'disabled' : ''}>${DOWN}</button></div>
      <input type="text" class="tname" data-rename="${sc}:${id}" value="${esc(t.name)}" placeholder="Nome da missão" aria-label="Nome da missão">
      <select class="kind" data-kind="${key}" aria-label="Tipo da missão ${esc(t.name)}" title="Fixa: a coluna é sempre a mesma. Rotativa: a missão muda de tempos em tempos e você escolhe qual está valendo.">
        <option value="fixa" ${rot ? '' : 'selected'}>Fixa</option><option value="rot" ${rot ? 'selected' : ''}>Rotativa</option></select>
      <button class="ib danger" data-deltask="${sc}:${id}" aria-label="Remover ${esc(t.name)}" title="Remover">${TRASH}</button>
      ${rot ? `<div class="rotbox">
        <div class="tsub"><span>Valendo agora</span><div class="rsel" role="group" aria-label="Opção da rotação valendo agora">${rselHTML(t)}</div></div>
        <label class="tsub"><span>Opções da rotação</span><input type="text" data-ropts="${key}" value="${esc(t.rotOpts.join(', '))}" placeholder="V1, V2, V3" aria-label="Opções da rotação, separadas por vírgula"></label>
        <p class="hint2">Separe as opções por vírgula. A coluna mostra no cabeçalho a opção que estiver valendo; troque-a aqui quando a rotação mudar.</p></div>` : ''}
    </div>`;
  }

  const LBK = 'gcpanel.lastBackup';
  function lastBackupText() {
    let t = null; try { t = localStorage.getItem(LBK); } catch (e) {}
    if (!t) return '<b>Nenhum backup baixado ainda.</b> Baixe um arquivo de vez em quando: se os dados do navegador forem limpos, o preenchimento dos personagens se perde.';
    return 'Último backup baixado em <b>' + new Date(+t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + '</b>.';
  }
  function renderSettings() {
    const body = $('#modalBody'), keep = body.dataset.tab === stab ? body.scrollTop : 0;
    $('#mnav').innerHTML = `<div class="mt">Configurações</div>` + STABS.map(t =>
      `<button class="mtab" data-tab="${t.id}" ${t.id === stab ? 'aria-current="page"' : ''}>${svg(t.icon)}<span>${t.label}</span></button>`).join('');
    $('#mtitle').textContent = STABS.find(t => t.id === stab).title;
    const P = {
      visual: () => `
        <p class="lead">Escolha o visual do painel. A mudança é aplicada na hora.</p>
        <div class="themes2">${THEMES.map(([k, n, d, bg, pn, ac]) => `
          <button class="tcard" data-theme="${k}" aria-pressed="${S.theme === k}">
            <span class="mini" style="background:${bg}"><i style="background:${pn}"></i><i style="background:${pn}"></i><u style="background:${ac}"></u></span>
            <b>${n}</b><small>${d}</small></button>`).join('')}</div>`,
      reset: () => `
        <p class="lead">Informe quando o servidor reinicia as missões. Ao passar o reset, as marcações do período são limpas sozinhas.</p>
        <div class="card2">
          <h4>Dia do reset semanal</h4>
          <div class="dayseg" role="group" aria-label="Dia do reset semanal">${DAYS.map((d, i) => `<button data-day="${i}" aria-pressed="${i === S.reset.weekDay}" title="${d}">${d.slice(0, 3)}</button>`).join('')}</div>
          <div class="grid2">
            <div><label class="fl" for="rTime">Horário do reset</label><input type="time" id="rTime" value="${pad2(S.reset.hour)}:${pad2(S.reset.minute)}"></div>
            <div><label class="fl" for="rTz">Fuso do servidor</label><select id="rTz">${tzOptions()}</select></div>
          </div>
          <p class="note">O reset diário usa o mesmo horário. Mudar estes campos não apaga o que você já marcou.</p>
        </div>
        <div class="card2 preview" id="rPrev" aria-live="polite">${resetPreviewHTML()}</div>
        <p class="note">Datas mostradas no horário do seu computador.</p>`,
      missoes: () => `
        <p class="lead">Renomeie, reordene ou remova missões. Também dá para arrastar o cabeçalho da coluna na tela de Missões.</p>
        <div class="card2"><h4>Semanais</h4>${S.tasks.weekly.map((t, i, a) => taskRow('weekly', t, i, a.length)).join('')}
          <button class="addbtn" data-addtask="weekly">+ Adicionar missão semanal</button></div>
        <div class="card2"><h4>Diárias</h4>${S.tasks.daily.map((t, i, a) => taskRow('daily', t, i, a.length)).join('')}
          <button class="addbtn" data-addtask="daily">+ Adicionar missão diária</button></div>
        <p class="note">Toda missão pode ser <b>Fixa</b> (a coluna é sempre a mesma) ou <b>Rotativa</b> (a missão muda de tempos em tempos, como as do Vazio). Na rotativa você lista as opções e marca a que está valendo; o cabeçalho da coluna mostra essa opção.</p>`,
      equip: () => `
        <p class="lead">Os espaços seguem o jogo: Arma, Armadura, Acessórios e Joias. Aqui você renomeia, troca ícones e ajusta as faixas dos atributos.</p>
        <div class="card2"><h4>Espaços de equipamento</h4>${S.slots.map(sl => `
          <div class="trow"><span class="sico" title="Ícone do espaço">${slotIcon(sl)}</span>
          <input type="text" class="tname" data-slotname="${esc(sl.id)}" value="${esc(sl.name)}" maxlength="24" aria-label="Nome do espaço">
          <label class="upbtn" title="Trocar o ícone por uma imagem sua (PNG/JPG)">Ícone<input type="file" accept="image/png,image/jpeg,image/webp" data-slotico="${esc(sl.id)}" class="sr"></label>
          ${sl.ic ? `<button class="ib" data-slotnoico="${esc(sl.id)}" aria-label="Voltar ao ícone padrão" title="Ícone padrão">&#8634;</button>` : ''}</div>`).join('')}</div>
        ${S.slots.length ? recHTML() : ''}
        <p class="note">Cada personagem guarda, por espaço, o nome do item, o aprimoramento (+N) e os atributos. O botão <b>Ícone</b> troca o desenho padrão por uma imagem sua (por exemplo, o ícone do item do Vazio). Remover um espaço apenas o esconde das telas.</p>`,
      ordem: () => `
        <p class="lead">A ordem dos personagens é única e vale para Missões, Personagens e Materiais. Ela só pode ser alterada no painel de ordenação, com os botões ↑ e ↓.</p>
        <div class="actions"><button class="btn primary" id="oOpen">Abrir painel de ordenação</button></div>
        <p class="note">Nível, despertar e quem aparece nas missões ficam no menu <b>Personagens</b>.</p>`,
      backup: () => `
        <p class="lead">Os dados ficam só neste navegador. Copie o texto para guardar um backup, ou cole um backup e importe.</p>
        <div class="card2"><h4>Arquivo de backup</h4>
          <p class="note" style="margin-top:0">${lastBackupText()}</p>
          <div class="actions"><button class="btn primary" id="bFile">Baixar backup (.json)</button><label class="btn" id="bOpenL">Importar de arquivo…<input type="file" accept="application/json,.json" id="bOpen" class="sr"></label></div></div>
        <div class="card2"><h4>Backup em texto</h4>
          <textarea id="backup" spellcheck="false" aria-label="Backup em JSON">${esc(JSON.stringify(S))}</textarea>
          <div class="actions"><button class="btn" id="bCopy">Copiar</button><button class="btn primary" id="bImport">Importar</button></div></div>
        <div class="card2 danger"><h4>Zona de perigo</h4>
          <p class="note" style="margin-top:0">Apaga todas as marcações e configurações deste navegador.</p>
          <div class="actions"><button class="btn danger" id="bReset">Apagar tudo</button></div></div>`,
    };
    body.dataset.tab = stab;
    body.innerHTML = P[stab]();
    body.scrollTop = keep;
  }
  setInterval(() => { const p = $('#rPrev'); if (p && $('#modal').classList.contains('open')) p.innerHTML = resetPreviewHTML(); }, 30000);

  $('#modal').addEventListener('click', e => {
    const t = e.target;
    if (t.closest('#closeModal')) { closeSettings(); return; }
    const tab = t.closest('.mtab');
    if (tab) { stab = tab.dataset.tab; renderSettings(); return; }
    const th = t.closest('button[data-theme]');
    if (th) { S.theme = th.dataset.theme; document.documentElement.dataset.theme = S.theme; save(); renderSettings(); return; }
    const rsel = t.closest('[data-rsel]');
    if (rsel) { const [rsc, rid] = (rsel.closest('.trow').querySelector('[data-ropts]')?.dataset.ropts || ':').split(':'), vr = S.tasks[rsc]?.find(x => x.id === rid); if (vr) { vr.rotSel = rsel.dataset.rsel; save(); renderSettings(); } return; }
    const day = t.closest('[data-day]');
    if (day) { applyReset(() => { S.reset.weekDay = +day.dataset.day; }); renderSettings(); return; }
    const tm = t.closest('[data-tmove]');
    if (tm) {
      const [sc, id, d] = tm.dataset.tmove.split(':'), l = S.tasks[sc], i = l.findIndex(x => x.id === id), j = i + +d;
      if (i >= 0 && l[j]) { [l[i], l[j]] = [l[j], l[i]]; save(); renderSettings(); }
      return;
    }
    const sm = t.closest('[data-smove]');
    if (t.closest('[data-radd]')) {
      const sl = recSel(), sel = $('#rNew').value; let o = ATTRS.find(x => x.k === sel);
      const add = o => { if (o && sl.rec.length < 12) { sl.rec.push({ k: o.k, lo: o.lo, hi: o.hi, p: !!o.p }); save(); renderSettings(); } };
      if (sel === '__c') { askDialog({ title: 'Novo atributo', text: 'Dê um nome ao atributo personalizado.', input: { label: 'Nome do atributo', placeholder: 'Ex.: Resistência', max: 32 }, ok: 'Adicionar' }).then(nm => { if (nm) add({ k: nm.slice(0, 32), lo: 0, hi: 0 }); }); return; }
      add(o); return;
    }
    const rd = t.closest('[data-rdel]');
    if (rd) { recSel().rec.splice(+rd.dataset.rdel, 1); save(); renderSettings(); return; }
    if (t.closest('[data-rcopy]')) { const cur = recSel(), src = cur.rec; S.slots.filter(x => x.grp === cur.grp).forEach(x => { x.rec = src.map(r => ({ ...r })); }); save(); toast('Lista copiada para o mesmo grupo'); return; }
    const ni = t.closest('[data-slotnoico]');
    if (ni) { const sl = S.slots.find(x => x.id === ni.dataset.slotnoico); if (sl) { sl.ic = undefined; save(); renderSettings(); } return; }
    if (sm) { const [id, d] = sm.dataset.smove.split(':'), l = S.slots, i = l.findIndex(x => x.id === id), j = i + +d; if (i >= 0 && l[j]) { [l[i], l[j]] = [l[j], l[i]]; save(); renderSettings(); } return; }
    if (t.closest('[data-addslot]')) { S.slots.push({ id: 's' + Date.now().toString(36), name: 'Novo espaço' }); save(); renderSettings(); return; }
    const ds = t.closest('[data-delslot]');
    if (ds) { S.slots = S.slots.filter(x => x.id !== ds.dataset.delslot); save(); renderSettings(); return; }
    const add = t.closest('[data-addtask]');
    if (add) { const sc = add.dataset.addtask; S.tasks[sc].push({ id: sc[0] + Date.now().toString(36), name: 'Nova missão' }); save(); renderSettings(); return; }
    const del = t.closest('[data-deltask]');
    if (del) { const [sc, id] = del.dataset.deltask.split(':'); S.tasks[sc] = S.tasks[sc].filter(x => x.id !== id); delete S.done[sc].map[id]; delete S.hidden[id]; save(); renderSettings(); return; }
    if (t.id === 'bFile') {
      const d = new Date(), pz = n => String(n).padStart(2, '0'), name = `gc-painel-backup-${d.getFullYear()}-${pz(d.getMonth() + 1)}-${pz(d.getDate())}.json`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      try { localStorage.setItem(LBK, String(Date.now())); } catch (err) {}
      renderSettings(); toast('Backup baixado'); return;
    }
    if (t.id === 'bCopy') {
      const ta = $('#backup'); ta.select();
      (navigator.clipboard?.writeText(ta.value) || Promise.reject()).then(() => toast('Backup copiado'), () => toast('Selecione o texto e use Ctrl+C'));
      return;
    }
    if (t.id === 'bImport') {
      try { S = merge(DEFAULTS(), JSON.parse($('#backup').value)); ensurePeriods(); save(); renderSettings(); document.documentElement.dataset.theme = S.theme; toast('Backup importado'); }
      catch (err) { toast('JSON inválido'); }
      return;
    }
    if (t.id === 'bReset') {
      if (t.dataset.sure) { S = DEFAULTS(); ensurePeriods(); save(); document.documentElement.dataset.theme = S.theme; renderSettings(); toast('Dados apagados'); }
      else { t.dataset.sure = '1'; t.textContent = 'Clique de novo para confirmar'; }
    }
  });
  $('#modal').addEventListener('change', e => {
    const t = e.target; if (t.id !== 'bOpen' || !t.files[0]) return;
    const r = new FileReader();
    r.onload = () => { try { S = merge(DEFAULTS(), JSON.parse(r.result)); ensurePeriods(); save(); document.documentElement.dataset.theme = S.theme; renderSettings(); toast('Backup importado do arquivo'); } catch (err) { toast('Arquivo inválido'); } };
    r.readAsText(t.files[0]); t.value = '';
  });
  $('#modal').addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.rf && !(t instanceof HTMLSelectElement)) {
      const row = t.closest('[data-ri]'), r = recSel().rec[+row.dataset.ri]; if (!r) return;
      if (t.dataset.rf === 'p') r.p = t.checked; else r[t.dataset.rf] = num(t.value);
      save(); return;
    }
    if (t.dataset.slotname) { const sl = S.slots.find(x => x.id === t.dataset.slotname); if (sl) { sl.name = t.value.slice(0, 24) || ' '; save(); } return; }
    if (t.dataset.rename) { const [sc, id] = t.dataset.rename.split(':'); const task = S.tasks[sc].find(x => x.id === id); if (task) { task.name = t.value || ' '; save(); } }
  });
  // ajuste de configuração não é um reset: mantém as marcações do período
  function applyReset(fn) {
    const seen = S.rotSeen === S.done.weekly.key;
    fn();
    for (const sc of ['weekly', 'daily']) S.done[sc].key = periodStart(sc).getTime();
    if (seen) S.rotSeen = S.done.weekly.key;
    save();
  }
  $('#modal').addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'recSlot') { recSlot = t.value; renderSettings(); return; }
    if (t.dataset.rf === 'k') {
      const r = recSel().rec[+t.closest('[data-ri]').dataset.ri], o = ATTRS.find(q => q.k === t.value); if (!r) return;
      r.k = t.value; if (o && !r.lo && !r.hi) { r.lo = o.lo; r.hi = o.hi; r.p = !!o.p; } save(); renderSettings(); return;
    }
    if (t.dataset.slotico) {
      const f = t.files && t.files[0], sl = S.slots.find(x => x.id === t.dataset.slotico); if (!f || !sl) return;
      const img = new Image(), url = URL.createObjectURL(f);
      img.onload = () => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 64;
        const cx = cv.getContext('2d'), k = Math.min(64 / img.width, 64 / img.height), w = img.width * k, h = img.height * k;
        cx.drawImage(img, (64 - w) / 2, (64 - h) / 2, w, h); URL.revokeObjectURL(url);
        sl.ic = cv.toDataURL('image/png'); save(); renderSettings();
      };
      img.onerror = () => { URL.revokeObjectURL(url); toast('Imagem inválida'); };
      img.src = url; return;
    }
    if (t.dataset.kind) {
      const [sc, id] = t.dataset.kind.split(':'), task = S.tasks[sc]?.find(x => x.id === id); if (!task) return;
      if (t.value === 'rot') { task.rotOpts = task.rotOpts || (task.grp === 'vazio' ? ['V1', 'V2', 'V3'] : ['Opção 1', 'Opção 2']); task.rotSel = task.rotSel || task.rotOpts[0]; }
      else { delete task.rotOpts; delete task.rotSel; }
      save(); renderSettings(); return;
    }
    if (t.dataset.ropts) {
      const [sc, id] = t.dataset.ropts.split(':'), task = S.tasks[sc]?.find(x => x.id === id); if (!task) return;
      const opts = [...new Set(t.value.split(',').map(x => x.trim()).filter(Boolean))].slice(0, 8);
      if (opts.length) { task.rotOpts = opts; if (!opts.includes(task.rotSel)) task.rotSel = opts[0]; save(); }
      t.value = task.rotOpts.join(', ');
      const box = t.closest('.rotbox')?.querySelector('.rsel'); if (box) box.innerHTML = rselHTML(task);
      return;
    }
    if (t.id === 'rTime' && /^\d\d:\d\d$/.test(t.value)) applyReset(() => { const [h, m] = t.value.split(':'); S.reset.hour = +h; S.reset.minute = +m; });
    if (t.id === 'rTz') applyReset(() => { S.reset.tz = t.value === 'local' ? 'local' : +t.value; });
    if (t.id === 'rTime' || t.id === 'rTz') $('#rPrev').innerHTML = resetPreviewHTML();
  });

  // ---------- Início ----------
  ensurePeriods();
  const h0 = location.hash.slice(1);
  if (MODULES.some(m => m.id === h0)) route = h0;
  renderShell(); renderView();
  setInterval(() => { if (ensurePeriods() && route === 'missoes') renderTable(); updateSub(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ensurePeriods() && route === 'missoes') renderTable(); updateSub(); });
})();
