/* Sincronização na nuvem (Supabase): login por link de e-mail + um documento JSON por pessoa.
   Sem biblioteca: fala direto com as APIs REST do Supabase. A chave abaixo é a chave PÚBLICA (publishable);
   a segurança vem das regras RLS do banco (supabase/schema.sql). Nunca coloque a chave secret/service_role aqui. */
(function () {
  const URL_ = 'https://aeveopoucuxdbhklaynz.supabase.co';
  const KEY = 'sb_publishable_W5ZFcKwpDBc0iR19M_QNWA_dVNvWSFK';
  const SK = 'gcpanel.cloud', TSK = 'gcpanel.ts', DATA = 'gcpanel.v1', BAK = 'gcpanel.v1.bak';
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const now = () => Date.now();
  const lget = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lset = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } };
  const ldel = k => { try { localStorage.removeItem(k); } catch (e) { /* idem */ } };

  // "apagar ao fechar": enquanto há uma aba aberta ela marca presença (HB). Se ninguém marcou há mais de 20 s,
  // o painel foi fechado: ao abrir de novo, apaga sessão e dados locais ANTES de o painel carregá-los.
  const VOL = 'gcpanel.volatile', HB = 'gcpanel.hb', WIPE = [DATA, TSK, BAK, 'gcpanel.linked', 'gcpanel.lastBackup', SK, 'gcpanel.appr'];
  const volatile = () => lget(VOL) !== '0';
  if (lget(SK) && volatile() && now() - (+lget(HB) || 0) > 20000) WIPE.filter(k => k !== SK).forEach(ldel);
  setInterval(() => { if (lget(SK)) lset(HB, String(now())); }, 5000);
  if (lget(SK)) lset(HB, String(now()));

  let sess = null; try { sess = JSON.parse(lget(SK) || 'null'); } catch (e) { sess = null; }
  let status = sess ? 'idle' : 'off';     // off | idle | sync | ok | err | offline
  let msg = '', sentTo = '', timer = 0, busy = false, lastOk = 0, authErr = '', amode = lget('gcpanel.pw') === '1' ? 'pass' : 'link', pwOpen = false, pwOk = '', nameMsg = { t: '', ok: true };

  // ---------- portão de acesso: sem login e sem aprovação, o painel nem aparece ----------
  // gstate: login | check | pending | denied | error | sent (link enviado) | confirm (cadastro criado)
  const APPR = 'gcpanel.appr';
  let gstate = sess ? 'check' : 'login', gtab = 'pass', gmsg = '', gmail = '', unlocked = false, isAdmin = false, reqs = [], reqErr = '';
  document.body.classList.add('gated');

  // ---------- retorno do link mágico: #access_token=...&refresh_token=... ----------
  function readHash() {
    const h = location.hash.slice(1);
    if (!/(^|&)(access_token|error)=/.test(h)) return false;
    const p = new URLSearchParams(h);
    history.replaceState(null, '', location.pathname + location.search);
    if (p.get('error')) { authErr = p.get('error_description') || p.get('error'); gmsg = authErr; return true; }
    sess = { access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_at: +p.get('expires_at') ? +p.get('expires_at') * 1000 : now() + (+p.get('expires_in') || 3600) * 1000, user: null };
    lset(SK, JSON.stringify(sess)); lset(HB, String(now())); status = 'idle'; return true;
  }
  readHash();
  addEventListener('hashchange', () => { if (readHash()) location.reload(); });

  const hdr = tok => ({ apikey: KEY, Authorization: 'Bearer ' + (tok || KEY), 'Content-Type': 'application/json' });
  async function api(path, opt = {}, tok) {
    const r = await fetch(URL_ + path, { ...opt, headers: { ...hdr(tok), ...(opt.headers || {}) } });
    if (!r.ok) { const t = await r.text().catch(() => ''); const e = new Error('HTTP ' + r.status + ' ' + t.slice(0, 160)); e.status = r.status; throw e; }
    const t = await r.text(); return t ? JSON.parse(t) : null;
  }
  const cleanName = n => String(n == null ? '' : n).replace(/\s+/g, ' ').trim().slice(0, 24);
  function setSess(s) { sess = s; if (s) { lset(SK, JSON.stringify(s)); lset(HB, String(now())); } else ldel(SK); }
  async function token(force) {
    if (!sess) return null;
    if (!force && sess.expires_at - now() > 60000) return sess.access_token;
    try {
      const j = await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: sess.refresh_token }) });
      setSess({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: now() + (j.expires_in || 3600) * 1000, user: sess.user || (j.user && { id: j.user.id, email: j.user.email }) });
    } catch (e) { if (e.status >= 400 && e.status < 500) { clearTimeout(timer); timer = 0; setSess(null); status = 'off'; msg = 'Sessão expirada. Entre de novo.'; changed(); } throw e; }
    return sess && sess.access_token;
  }
  // chamada autenticada: se o servidor recusar por token vencido/inválido, renova o token e tenta de novo uma vez
  async function authed(path, opt) {
    try { return await api(path, opt, await token()); }
    catch (e) { if ((e.status === 401 || e.status === 403) && /jwt|expired/i.test(e.message) && sess) return api(path, opt, await token(true)); throw e; }
  }
  async function me() {
    if (sess && sess.user && sess.user.id) return sess.user;
    const u = await authed('/auth/v1/user', {});
    setSess({ ...sess, user: { id: u.id, email: u.email, name: cleanName(u.user_metadata && u.user_metadata.name) } }); return sess.user;
  }

  // ---------- dados ----------
  const localTs = () => +lget(TSK) || 0;
  const hasLocal = () => !!lget(DATA);
  const pending = () => !!timer;
  function modalOpen() { return !!document.querySelector('.modal-bg.open'); }
  async function pull() {
    const u = await me(), rows = await authed('/rest/v1/paineis?select=dados&user_id=eq.' + encodeURIComponent(u.id), {});
    return rows && rows[0] ? rows[0].dados : null;
  }
  async function push() {
    const u = await me(), snap = lget(DATA); if (!snap) return;
    const dados = JSON.parse(snap); dados._ts = localTs() || now();
    await authed('/rest/v1/paineis?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: u.id, dados }) });
  }
  async function run(fn) {
    if (!sess || busy || !unlocked) return false; busy = true; status = 'sync'; changed();
    try { await fn(); status = 'ok'; lastOk = now(); msg = ''; return true; }
    catch (e) { status = navigator.onLine === false || e instanceof TypeError ? 'offline' : 'err'; msg = status === 'offline' ? 'Sem conexão. Suas alterações ficam neste navegador e serão enviadas quando a internet voltar.' : 'Não foi possível sincronizar agora. Suas alterações continuam salvas neste navegador e serão reenviadas. Detalhe: ' + e.message; if (sess) schedule(30000); return false; }
    finally { busy = false; changed(); }
  }
  async function sync() {
    return run(async () => {
      const remote = await pull(), uid = sess.user.id, linked = lget('gcpanel.linked') === uid;
      if (!remote) { if (hasLocal()) await push(); lset('gcpanel.linked', uid); return; }
      const rts = +remote._ts || 0, lts = localTs();
      // primeira vez que este navegador entra nesta conta: o que já está na nuvem sempre vence (nunca sobrescreve com dados novos/vazios)
      if (rts > lts || !linked) {
        if (modalOpen() || pending()) return;                       // não troca os dados com algo aberto/pendente
        if (hasLocal()) lset(BAK, lget(DATA));                      // cópia de segurança do que havia aqui
        delete remote._ts; window.GCApp && window.GCApp.set(remote, rts); lset('gcpanel.linked', uid);
      } else if (lts > rts) await push();
      else lset('gcpanel.linked', uid);
    });
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => { timer = 0; if (sess && unlocked) run(push); }, ms); }

  const L = {
    touch() { lset(TSK, String(now())); if (sess && unlocked) { status = 'sync'; changed(); schedule(1500); } },
    user: () => sess && sess.user, status: () => status, message: () => msg, loggedIn: () => !!sess, sync,
    async signIn(email) {
      const back = location.origin + location.pathname;
      await api('/auth/v1/otp?redirect_to=' + encodeURIComponent(back), { method: 'POST', body: JSON.stringify({ email, create_user: true }) });
      sentTo = email; changed();
    },
    // entrar com e-mail e senha: sem e-mail para abrir; o navegador/gerenciador de senhas preenche
    async signInPassword(email, password) {
      let j;
      try { j = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) }); }
      catch (e) {
        if (e.status === 400 || e.status === 401) throw new Error('E-mail ou senha incorretos. Se você ainda não criou uma senha, entre pelo link e crie uma em Conta.');
        throw e;
      }
      setSess({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: now() + (j.expires_in || 3600) * 1000, user: j.user ? { id: j.user.id, email: j.user.email, name: cleanName(j.user.user_metadata && j.user.user_metadata.name) } : null });
      lset('gcpanel.pw', '1'); status = 'idle'; location.reload();
    },
    // criar conta: fica "pendente" até o administrador aprovar
    async signUp(email, password) {
      const j = await api('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email, password }) });
      if (j && j.access_token) {
        setSess({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: now() + (j.expires_in || 3600) * 1000, user: j.user ? { id: j.user.id, email: j.user.email, name: '' } : null });
        lset('gcpanel.pw', '1'); location.reload(); return 'in';
      }
      return 'confirm';
    },
    // sair sem perguntar (tela de aguardo: não há nada a perder)
    signOutQuiet() { clearTimeout(timer); timer = 0; setSess(null); WIPE.forEach(ldel); ldel(HB); location.reload(); },
    // nome de perfil: aparece no menu ao lado da nuvem; fica na conta (user_metadata) e é copiado neste navegador
    async setName(name) {
      name = cleanName(name); if (!sess) return;
      setSess({ ...sess, user: { ...(sess.user || {}), name } }); changed();
      await authed('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ data: { name } }) });
    },
    // cria ou troca a senha da conta (precisa estar conectado)
    async setPassword(password) {
      await authed('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password }) });
      lset('gcpanel.pw', '1');
    },
    // sair = desconectar E apagar a cópia local deste navegador (para o próximo a entrar não herdar estes dados)
    async signOut() {
      let unsynced = pending() || status === 'err' || status === 'offline';
      if (pending()) { clearTimeout(timer); timer = 0; if (!(await run(push))) unsynced = true; else unsynced = false; }
      const ask = unsynced
        ? 'Atenção: há alterações que ainda NÃO foram enviadas para a nuvem e elas serão perdidas.\n\nSair apaga os dados deste navegador. Continuar?'
        : 'Sair apaga os dados deste navegador (eles continuam salvos na nuvem e voltam quando você entrar de novo). Continuar?';
      if (!(window.GCConfirm ? await window.GCConfirm({ title: 'Sair da conta?', text: ask, ok: 'Sair e apagar dados locais', danger: true }) : confirm(ask))) return false;
      clearTimeout(timer); timer = 0; setSess(null);
      WIPE.forEach(ldel); ldel(HB);
      status = 'off'; msg = ''; sentTo = ''; location.reload(); return true;
    },
  };
  window.Cloud = L;


  // ---------- portão: telas de entrada, aguardo e aprovação ----------
  const MAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  const BRAND = '<div class="gbrand">Grand Chase<small>Painel de controle</small></div>';
  function gateHTML() {
    const err = gmsg ? `<p class="am err">${esc(gmsg)}</p>` : '';
    const u = sess && sess.user;
    if (gstate === 'check') return `${BRAND}<p class="am">Verificando seu acesso…</p>`;
    if (gstate === 'pending') return `${BRAND}<h2>Aguardando aprovação</h2>
      <p class="am">Sua conta${u && u.email ? ' <b>' + esc(u.email) + '</b>' : ''} foi criada e está esperando a aprovação do administrador. Assim que ele aprovar, o painel libera.</p>${err}
      <div class="aact"><button class="btn primary" data-gcheck>Verificar de novo</button><button class="btn ghost" data-gout>Sair</button></div>`;
    if (gstate === 'denied') return `${BRAND}<h2>Acesso não autorizado</h2>
      <p class="am">O administrador não liberou o acesso desta conta${u && u.email ? ' (<b>' + esc(u.email) + '</b>)' : ''}.</p>
      <div class="aact"><button class="btn ghost" data-gout>Sair</button></div>`;
    if (gstate === 'error') return `${BRAND}<h2>Não foi possível verificar</h2>
      <p class="am err">${esc(gmsg || 'Falha de conexão.')}</p>
      <div class="aact"><button class="btn primary" data-gcheck>Tentar de novo</button><button class="btn ghost" data-gout>Sair</button></div>`;
    if (gstate === 'sent') return `${BRAND}<h2>Confira seu e-mail</h2>
      <p class="am">Enviamos um link de acesso para <b>${esc(gmail)}</b>. Abra o e-mail <b>neste navegador</b> e clique no link. Pode levar um minuto; veja também o spam.</p>
      <div class="aact"><button class="btn ghost" data-gback>Voltar</button></div>`;
    if (gstate === 'confirm') return `${BRAND}<h2>Cadastro criado</h2>
      <p class="am">Enviamos um e-mail de confirmação para <b>${esc(gmail)}</b>. Confirme por lá e depois entre aqui. Em seguida, o administrador precisa aprovar seu acesso.</p>
      <div class="aact"><button class="btn primary" data-gback>Ir para o login</button></div>`;
    const tabs = `<div class="amodes" role="tablist" aria-label="Acesso"><button type="button" role="tab" data-gtab="pass" aria-selected="${gtab === 'pass'}">Entrar</button><button type="button" role="tab" data-gtab="new" aria-selected="${gtab === 'new'}">Criar conta</button><button type="button" role="tab" data-gtab="link" aria-selected="${gtab === 'link'}">Link por e-mail</button></div>`;
    const head = `${BRAND}<h2>Acesso restrito</h2><p class="am">Entre para usar o painel. Contas novas só liberam depois que o administrador aprovar.</p>${err}${tabs}`;
    if (gtab === 'new') return `${head}<form data-gnewform autocomplete="on"><label class="al" for="gemail">E-mail</label><input id="gemail" name="username" type="email" autocomplete="username" placeholder="voce@exemplo.com" required>
      <label class="al" for="gp1">Senha <small>(mínimo 8 caracteres)</small></label><input id="gp1" type="password" autocomplete="new-password" minlength="8" required>
      <label class="al" for="gp2">Repita a senha</label><input id="gp2" type="password" autocomplete="new-password" minlength="8" required>
      <p class="am err" id="gerr" hidden></p><div class="aact"><button class="btn primary" type="submit">Criar conta e pedir acesso</button></div></form>`;
    if (gtab === 'link') return `${head}<form data-glinkform><label class="al" for="gemail">E-mail</label><input id="gemail" type="email" autocomplete="email" placeholder="voce@exemplo.com" required>
      <p class="am err" id="gerr" hidden></p><div class="aact"><button class="btn primary" type="submit">Enviar link de acesso</button></div></form>`;
    return `${head}<form data-gpassform autocomplete="on"><label class="al" for="gemail">E-mail</label><input id="gemail" name="username" type="email" autocomplete="username" placeholder="voce@exemplo.com" required>
      <label class="al" for="gpass">Senha</label><input id="gpass" name="password" type="password" autocomplete="current-password" required>
      <p class="am err" id="gerr" hidden></p><div class="aact"><button class="btn primary" type="submit">Entrar</button></div></form>`;
  }
  function renderGate() {
    const g = $('#gate'); if (!g || unlocked) return;
    const had = document.activeElement && document.activeElement.id, val = $('#gemail') && $('#gemail').value;
    $('#gcard').innerHTML = gateHTML();
    if (val && $('#gemail')) $('#gemail').value = val;
    const f = $('#gemail'); if (f && !had) setTimeout(() => f.focus(), 30);
  }
  function unlock() {
    if (unlocked) return; unlocked = true;
    document.body.classList.remove('gated'); $('#gate') && $('#gate').remove();
    dispatchEvent(new Event('resize')); renderBtn(); sync();
    if (isAdmin) { loadReqs(); setInterval(() => { if (!document.hidden) loadReqs(); }, 60000); }
  }
  let pollT = 0;
  async function checkAccess() {
    gstate = 'check'; gmsg = ''; renderGate();
    try {
      const u = await me(), q = '/rest/v1/perfis?select=status,admin&user_id=eq.' + encodeURIComponent(u.id);
      let rows = await authed(q, {});
      if (!rows || !rows[0]) {            // conta anterior ao sistema de aprovação: registra o pedido
        try { await authed('/rest/v1/perfis', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: u.id, email: u.email || '', status: 'pendente' }) }); } catch (e) { /* já existe */ }
        rows = await authed(q, {});
      }
      const p = rows && rows[0];
      if (p && p.status === 'aprovado') { isAdmin = !!p.admin; lset(APPR, u.id); unlock(); return; }
      ldel(APPR); gstate = p && p.status === 'recusado' ? 'denied' : 'pending';
      if (gstate === 'pending') { clearTimeout(pollT); pollT = setTimeout(() => { if (!unlocked && sess && gstate === 'pending') checkAccess(); }, 30000); }   // confere sozinho a cada 30 s
    } catch (e) {
      if (!sess) { gstate = 'login'; gmsg = 'Sessão expirada. Entre de novo.'; renderGate(); return; }
      if ((navigator.onLine === false || e instanceof TypeError) && sess.user && lget(APPR) === sess.user.id) { unlock(); return; }   // sem internet: libera quem já foi aprovado neste navegador
      gstate = 'error'; gmsg = navigator.onLine === false || e instanceof TypeError ? 'Sem conexão com o servidor. Verifique a internet.' : 'O servidor recusou a consulta. ' + e.message;
    }
    renderGate();
  }
  function mountGate() {
    const g = document.createElement('div'); g.id = 'gate'; g.innerHTML = '<div class="cmodal amodal gcard" id="gcard" role="dialog" aria-modal="true" aria-label="Acesso ao painel"></div>';
    document.body.appendChild(g); renderGate();
    g.addEventListener('click', e => {
      const t = e.target;
      if (t.closest('[data-gtab]')) { gtab = t.closest('[data-gtab]').dataset.gtab; gmsg = ''; renderGate(); setTimeout(() => $('#gemail') && $('#gemail').focus(), 30); }
      else if (t.closest('[data-gcheck]')) checkAccess();
      else if (t.closest('[data-gout]')) L.signOutQuiet();
      else if (t.closest('[data-gback]')) { gstate = 'login'; gtab = 'pass'; gmsg = ''; renderGate(); }
    });
    g.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, btn = f.querySelector('[type=submit]'), em = ($('#gemail').value || '').trim();
      const show = m => { const er = $('#gerr'); if (er) { er.textContent = m; er.hidden = false; } btn.disabled = false; };
      if (!MAIL_RE.test(em)) return show('Digite um e-mail válido, por exemplo nome@exemplo.com.');
      btn.disabled = true;
      try {
        if (f.matches('[data-gpassform]')) { if (!$('#gpass').value) return show('Digite a senha.'); await L.signInPassword(em, $('#gpass').value); }
        else if (f.matches('[data-glinkform]')) { await L.signIn(em); gmail = em; gstate = 'sent'; renderGate(); }
        else if (f.matches('[data-gnewform]')) {
          const a = $('#gp1').value, b = $('#gp2').value;
          if (a.length < 8) return show('Use pelo menos 8 caracteres.');
          if (a !== b) return show('As duas senhas não são iguais.');
          if (await L.signUp(em, a) === 'confirm') { gmail = em; gstate = 'confirm'; renderGate(); }
        }
      } catch (err) { show(/^HTTP/.test(err.message) ? 'Não foi possível concluir agora. ' + (/signup|disabled|not allowed/i.test(err.message) ? 'Novos cadastros estão desativados. ' : '') + 'Detalhe: ' + err.message : err.message); }
    });
    if (sess) checkAccess(); else if (gmsg) renderGate();
  }

  // ---------- administrador: solicitações de acesso ----------
  async function loadReqs() {
    try { reqs = await authed('/rest/v1/perfis?select=user_id,email,status,admin,criado&order=criado.desc', {}) || []; } catch (e) { /* mantém a lista anterior */ }
    changed();
  }
  async function setStatus(uid, st) {
    reqErr = '';
    await authed('/rest/v1/perfis?user_id=eq.' + encodeURIComponent(uid), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: st }) });
    await loadReqs();
  }
  const nPend = () => reqs.filter(r => r.status === 'pendente').length;
  function reqsHTML() {
    if (!isAdmin) return '';
    const mine = sess && sess.user && sess.user.id, list = reqs.filter(r => r.user_id !== mine).sort((a, b) => (a.status === 'pendente' ? 0 : 1) - (b.status === 'pendente' ? 0 : 1));
    const tag = { pendente: 'Pendente', aprovado: 'Aprovado', recusado: 'Recusado' };
    const date = r => new Date(r.criado).toLocaleDateString('pt-BR');
    return `<div class="areq"><h3>Solicitações de acesso${nPend() ? ` <span class="cnt warn">${nPend()} pendente${nPend() > 1 ? 's' : ''}</span>` : ''}</h3>
      ${reqErr ? `<p class="am err">${esc(reqErr)}</p>` : ''}
      ${list.length ? list.map(r => `<div class="arq ${r.status}"><span class="ae">${esc(r.email)}<small>${tag[r.status]} · cadastro em ${date(r)}</small></span><span class="abt">
        ${r.status !== 'aprovado' ? `<button class="btn small primary" data-areq="${esc(r.user_id)}:aprovado">Aprovar</button>` : ''}
        ${r.status !== 'recusado' ? `<button class="btn small ghost" data-areq="${esc(r.user_id)}:recusado">${r.status === 'aprovado' ? 'Revogar' : 'Recusar'}</button>` : ''}</span></div>`).join('') : '<p class="am"><small>Nenhuma solicitação ainda.</small></p>'}</div>`;
  }

  // ---------- interface: botão na barra lateral + janela ----------
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.3A8 8 0 109 20h9a5 5 0 000-10z"/></svg>';
  function label() {
    if (!sess) return ['Entrar', ''];
    const mail = (sess.user && sess.user.name) || (sess.user && sess.user.email ? sess.user.email.split('@')[0] : 'Conta');
    return [mail, { sync: 'sincronizando…', ok: 'sincronizado', err: 'falha ao sincronizar', offline: 'sem conexão', idle: 'conectado' }[status] || ''];
  }
  function renderBtn() {
    const b = $('#acct'); if (!b) return; const [t, s] = label();
    b.innerHTML = `${ICON}<span class="at">${esc(t)}${s ? `<small class="as ${status}">${s}</small>` : ''}</span>${isAdmin && nPend() ? `<i class="abadge" title="Solicitações de acesso pendentes">${nPend()}</i>` : ''}`;
  }
  function dlgBody() {
    const u = sess && sess.user;
    if (sess) return `<div class="adh"><h2>Conta</h2><button class="xbtn" data-aclose aria-label="Fechar"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <p class="am">Conectado${u && u.email ? ' como <b>' + esc(u.email) + '</b>' : ''}. Seus dados são salvos na nuvem e aparecem em qualquer aparelho em que você entrar. Ao sair, os dados deste navegador são apagados (continuam na nuvem).</p>
      <p class="am st ${status}">${{ sync: 'Sincronizando…', ok: 'Sincronizado' + (lastOk ? ' às ' + new Date(lastOk).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''), err: msg, offline: msg, idle: 'Conectado' }[status] || ''}</p>
      <label class="avol"><input type="checkbox" data-avol ${volatile() ? 'checked' : ''}><span>Apagar os dados deste navegador ao fechar<small>Você continua conectado: ao reabrir, os dados voltam da nuvem sem novo link. Quem abrir este navegador depois entra na sua conta — em computador compartilhado, use Sair.</small></span></label>
      <form class="aname" data-anameform><label class="al" for="aname">Nome do perfil <small>(aparece no menu, ao lado da nuvem)</small></label>
        <div class="arow"><input id="aname" type="text" maxlength="24" autocomplete="nickname" placeholder="${esc(u && u.email ? u.email.split('@')[0] : 'Seu nome')}" value="${esc(u && u.name || '')}"><button class="btn" type="submit">Salvar</button></div>
        <p class="am st ${nameMsg.ok ? 'ok' : 'err'}" id="anameMsg" ${nameMsg.t ? '' : 'hidden'}>${esc(nameMsg.t)}</p></form>
      ${pwOk ? `<p class="am st ok">${esc(pwOk)}</p>` : ''}
      ${pwOpen ? `<form class="apw" data-apwform autocomplete="on"><input type="text" name="username" autocomplete="username" value="${esc(u && u.email || '')}" hidden>
        <label class="al" for="apw1">Nova senha <small>(mínimo 8 caracteres)</small></label><input id="apw1" type="password" autocomplete="new-password" minlength="8" required>
        <label class="al" for="apw2">Repita a senha</label><input id="apw2" type="password" autocomplete="new-password" minlength="8" required>
        <p class="am err" id="apwerr" hidden></p>
        <div class="aact"><button class="btn primary" type="submit">Salvar senha</button><button class="btn ghost" type="button" data-apwcancel>Cancelar</button></div></form>`
      : `<div class="aact"><button class="btn" data-apwopen>${lget('gcpanel.pw') === '1' ? 'Alterar senha' : 'Criar senha de acesso'}</button></div><p class="am"><small>Com senha você entra sem esperar e-mail; o navegador pode preencher para você.</small></p>`}
      ${reqsHTML()}
      <div class="aact"><button class="btn" data-async>Sincronizar agora</button><button class="btn ghost" data-aout>Sair da conta</button></div>`;
    return `<div class="adh"><h2>Entrar para sincronizar</h2><button class="xbtn" data-aclose aria-label="Fechar"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      ${authErr ? `<p class="am err">${esc(authErr)}</p>` : ''}
      ${sentTo ? `<p class="am">Enviamos um link de acesso para <b>${esc(sentTo)}</b>. Abra o e-mail <b>neste navegador</b> e clique no link. Pode levar um minuto; veja também o spam.</p><div class="aact"><button class="btn ghost" data-aagain>Usar outro e-mail</button></div>`
      : `<div class="amodes" role="tablist" aria-label="Forma de entrar"><button type="button" role="tab" data-amode="pass" aria-selected="${amode === 'pass'}">E-mail e senha</button><button type="button" role="tab" data-amode="link" aria-selected="${amode === 'link'}">Link por e-mail</button></div>
         ${amode === 'pass'
           ? `<form data-apassform autocomplete="on"><label class="al" for="aemail">E-mail</label><input id="aemail" name="username" type="email" autocomplete="username" placeholder="voce@exemplo.com" required>
              <label class="al" for="apass">Senha</label><input id="apass" name="password" type="password" autocomplete="current-password" required>
              <p class="am err" id="aerr" hidden></p>
              <div class="aact"><button class="btn primary" type="submit">Entrar</button></div>
              <p class="am"><small>Ainda não tem senha? Entre uma vez pelo <a href="#" data-amode="link">link por e-mail</a> e crie a senha em Conta. Esqueceu? Use o link também.</small></p></form>`
           : `<p class="am">Você recebe um link por e-mail. Depois de entrar, seus dados ficam salvos na nuvem e acompanham você em qualquer aparelho. O que já está neste navegador é enviado na primeira vez.</p>
              <label class="al" for="aemail">E-mail</label><input id="aemail" type="email" autocomplete="email" placeholder="voce@exemplo.com"><p class="am err" id="aerr" hidden></p>
              <div class="aact"><button class="btn primary" data-asend>Enviar link de acesso</button></div>`}`}`;
  }
  function renderDlg() { const d = $('#adlg'); if (d && d.classList.contains('open')) $('#abody').innerHTML = dlgBody(); }
  function changed() { renderBtn(); renderDlg(); }
  function openDlg() { authErr = authErr; $('#abody').innerHTML = dlgBody(); $('#adlg').classList.add('open'); setTimeout(() => $('#aemail')?.focus(), 30); }
  function closeDlg() { $('#adlg').classList.remove('open'); authErr = ''; pwOpen = false; pwOk = ''; nameMsg = { t: '', ok: true }; }

  function mount() {
    const side = $('.side'), spacer = $('.side .spacer'); if (!side) return;
    const b = document.createElement('button'); b.className = 'nav acct'; b.id = 'acct'; b.title = 'Conta e sincronização'; side.insertBefore(b, spacer.nextSibling);
    const d = document.createElement('div'); d.className = 'modal-bg'; d.id = 'adlg';
    d.innerHTML = '<div class="cmodal amodal" role="dialog" aria-modal="true"><div class="cbody" id="abody"></div></div>'; document.body.appendChild(d);
    b.addEventListener('click', openDlg);
    d.addEventListener('click', async e => {
      const t = e.target;
      if (t.closest('[data-amode]')) { e.preventDefault(); amode = t.closest('[data-amode]').dataset.amode; authErr = ''; changed(); setTimeout(() => $('#aemail')?.focus(), 30); }
      else if (t.closest('[data-apwopen]')) { pwOpen = true; pwOk = ''; changed(); setTimeout(() => $('#apw1')?.focus(), 30); }
      else if (t.closest('[data-apwcancel]')) { pwOpen = false; changed(); }
      else if (t.closest('[data-aclose]')) closeDlg();
      else if (t.closest('[data-aout]')) { if (await L.signOut()) closeDlg(); }
      else if (t.closest('[data-areq]')) {
        const [uid, st] = t.closest('[data-areq]').dataset.areq.split(':'), r = reqs.find(x => x.user_id === uid), nome = r ? r.email : 'este usuário';
        if (st !== 'aprovado' && window.GCConfirm && !(await window.GCConfirm({ title: (st === 'recusado' && r && r.status === 'aprovado' ? 'Revogar' : 'Recusar') + ' acesso?', text: nome + ' ' + (r && r.status === 'aprovado' ? 'perde o acesso ao painel e aos dados salvos (que continuam guardados).' : 'não poderá usar o painel.'), ok: 'Confirmar', danger: true }))) return;
        try { await setStatus(uid, st); } catch (err) { reqErr = 'Não foi possível atualizar: ' + err.message; changed(); }
      }
      else if (t.closest('[data-aagain]')) { sentTo = ''; changed(); }
      else if (t.closest('[data-async]')) sync();
      else if (t.closest('[data-asend]')) {
        const el = $('#aemail'), er = $('#aerr'), v = (el.value || '').trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { er.textContent = 'Digite um e-mail válido, por exemplo nome@exemplo.com.'; er.hidden = false; return; }
        t.closest('[data-asend]').disabled = true;
        try { authErr = ''; await L.signIn(v); } catch (err) { er.textContent = 'Não foi possível enviar o link. Confira o e-mail digitado e tente de novo em instantes. Detalhe: ' + err.message; er.hidden = false; t.closest('[data-asend]').disabled = false; }
      }
    });
    d.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, btn = f.querySelector('[type=submit]');
      const show = m => { const er = f.querySelector('.am.err'); if (er) { er.textContent = m; er.hidden = false; } };
      if (f.matches('[data-anameform]')) {
        const v = $('#aname').value; btn.disabled = true;
        try { await L.setName(v); nameMsg = { t: cleanName(v) ? 'Nome salvo.' : 'Nome removido: o menu mostra seu e-mail.', ok: true }; }
        catch (err) { nameMsg = { t: 'Nome salvo só neste navegador: não deu para enviar à conta agora. Detalhe: ' + err.message, ok: false }; }
        changed(); return;
      }
      if (f.matches('[data-apassform]')) {
        const v = ($('#aemail').value || '').trim(), pw = $('#apass').value;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return show('Digite um e-mail válido, por exemplo nome@exemplo.com.');
        if (!pw) return show('Digite a senha.');
        btn.disabled = true;
        try { await L.signInPassword(v, pw); } catch (err) { btn.disabled = false; show(err.message.startsWith('HTTP') ? 'Não foi possível entrar agora. Verifique a conexão e tente de novo. Detalhe: ' + err.message : err.message); }
      } else if (f.matches('[data-apwform]')) {
        const a = $('#apw1').value, b = $('#apw2').value;
        if (a.length < 8) return show('Use pelo menos 8 caracteres.');
        if (a !== b) return show('As duas senhas não são iguais.');
        btn.disabled = true;
        try { await L.setPassword(a); pwOpen = false; pwOk = 'Senha salva. Da próxima vez, entre com e-mail e senha.'; changed(); }
        catch (err) { btn.disabled = false; show('Não foi possível salvar a senha agora. Tente de novo em instantes. Detalhe: ' + err.message); }
      }
    });
    d.addEventListener('change', e => { if (e.target.matches('[data-avol]')) lset(VOL, e.target.checked ? '1' : '0'); });
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'aemail' && $('[data-asend]')) $('[data-asend]').click(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && d.classList.contains('open')) { e.stopPropagation(); closeDlg(); } }, true);
    renderBtn(); mountGate();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  document.addEventListener('visibilitychange', () => {
    if (!sess || !unlocked) return;
    if (document.hidden) { if (pending()) { clearTimeout(timer); timer = 0; run(push); } } else sync();
  });
  addEventListener('online', () => { if (sess && unlocked) sync(); });
})();
