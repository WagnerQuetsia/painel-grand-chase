/* Espaços de equipamento e atributos fixos: usados pela aba Set. */
window.GCSET = (function () {
  'use strict';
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
  const fixOf = (sl, n) => { const m = n && FIXED[sl.id]; return m ? (m[n] || m['*'] || null) : null; };
  function DEFSLOTS() {
    const BV = ['Berkas', 'Vazio'];
    const L = (grp, arr) => arr.map(([id, name, opts]) => ({ id, name, grp, rec: grp === 'titulo' ? [] : DEFREC(grp), ...((opts || (['arma', 'armadura', 'acessorio'].includes(grp) ? BV : null)) ? { opts: opts || BV } : {}) }));
    const PIU = ['Piupiu', 'Enfraquecida', 'Completa', 'Perfeita', 'Caos'];
    return [].concat(L('arma', [['weapon', 'Arma'], ['weapon2', 'Arma 2'], ['weapon3', 'Arma 3'], ['weapon4', 'Arma 4']]),
      L('armadura', [['helmet', 'Elmo'], ['upper', 'Peitoral'], ['lower', 'Calça'], ['gloves', 'Luvas'], ['boots', 'Botas'], ['cape', 'Capa']]),
      L('acessorio', [['acc1', 'Diadema'], ['acc2', 'Máscara'], ['acc3', 'Asas'], ['acc4', 'Facas'], ['acc5', 'Escudos']]),
      L('titulo', [['title', 'Título', ['V1', 'V2', 'V3', 'V4', 'Abissal']]]),
      L('joia', [['ring', 'Anel', ['Piupiu', 'Esmaecido I', 'Forjado I', 'Brilhante I', 'Esmaecido II', 'Forjado II', 'Brilhante II', 'Esmaecido III', 'Forjado III', 'Brilhante III', 'Promessa III', 'Ciclo']],
        ['necklace', 'Colar', ['Chamas']], ['anklet', 'Tornozeleira', ['GP', 'Eternidade', 'Harmonia', 'Consolação', 'Escuridão', 'Apocalipse']],
        ['earring', 'Brinco', PIU], ['piercing', 'Piercing', PIU]]));
  }
  return { DEFREC, DEFSLOTS, FIXED, fixOf };
})();
