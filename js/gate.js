// gate.js · the public page. A visitor without an approved account (public.user_access, warehouse migration 022)
// is sent to the public landing page (landing.html, js/landing.js), where they sign in or ask for access. Back from a
// sign-in link (token in the address) the site stays a moment under a bar while this file confirms the account. An
// approved account gets the whole site. The index.html head script decides first (window.pkGateOn, cached approval
// 'pk-approved') so the page does not flash; this file confirms with the account.
// The data files stay public (they are the site's API): the gate keeps the site simple for visitors, it is not a lock.
(function () {
  'use strict';
  // the menu sections the admin chose for this account (public.user_access.sections, migration 026; null = all):
  // the others leave the menu, and their addresses lead back to Today. The sections are those of the current menu
  // (js/nav-v2.js: markets, renewables, power-system, tools, intelligence, games, and dashboards); the beta's menu
  // (js/beta-shell.js) is hidden page by page, each of its pages counted in the section of the current menu that holds
  // it (PKBeta.legacySection for the pages only the beta has). Set up before the public page's switch below: the limits
  // apply to an approved account whether that switch is on or not.
  // where an address the account may not open leads (owner, 10 Dec. 2026): the reader's start page (js/nav-v2.js, Home by
  // default), Home if that one is closed to the account too; the previous layout keeps Today's Expert view
  const limitHome = () => {
    const r = window.pkStartRoute ? pkStartRoute() : 'home';
    if (r === 'today') return '#today?v=2';
    return '#' + (routeOk(r) ? r : 'home');
  };
  let allowed = null;
  const secOfRoute = r => {
    if (window.PKBeta && PKBeta.on && PKBeta.legacySection) { const s = PKBeta.legacySection(r); if (s !== null && s !== undefined) return s; }
    const a = document.querySelector('#sidebar .sidebar-section[id^="sec-"] [data-route="' + r.replace(/"/g, '') + '"]'), sec = a && a.closest('.sidebar-section[id^="sec-"]');
    return sec ? sec.id.slice(4) : '';
  };
  const routeOk = route => {
    if (!allowed) return true;
    const r = (route != null ? String(route) : location.hash.replace(/^#/, '')).split('?')[0];
    if (!r || /^(today|home|solo=|board=)/.test(r)) return true;
    if (/^dashboards/.test(r)) return allowed.includes('dashboards');
    const s = secOfRoute(r);
    return !s || allowed.includes(s);
  };
  const back = () => location.replace(location.pathname + location.search + limitHome());
  function limit(sections) {
    allowed = Array.isArray(sections) ? sections : null;
    document.querySelectorAll('#sidebar .sidebar-section[id^="sec-"]').forEach(sec => {
      const off = allowed && !allowed.includes(sec.id.slice(4));
      sec.style.display = off ? 'none' : '';
      const d = sec.previousElementSibling; if (d && d.classList.contains('sidebar-divider')) d.style.display = off ? 'none' : '';
    });
    document.querySelectorAll('#sidebar [data-route="dashboards"], .pkb-mydash').forEach(a => { a.style.display = allowed && !allowed.includes('dashboards') ? 'none' : ''; });
    if (window.PKBeta && PKBeta.on && PKBeta.limitMenu) PKBeta.limitMenu(allowed ? r => routeOk(r) : null);
    if (!routeOk()) back();
  }
  // the beta opens pages without a change of hash (history.pushState): Back, Forward and links inside pages are checked too
  window.addEventListener('hashchange', () => { if (!routeOk()) back(); });
  window.addEventListener('popstate', () => { if (!routeOk()) back(); });
  document.addEventListener('click', e => {
    if (!allowed || !e.target.closest) return;
    const a = e.target.closest('a[data-route], a[href^="#"]'); if (!a) return;
    const r = a.dataset.route || a.getAttribute('href').slice(1);
    if (/^[a-z]/.test(r) && !routeOk(r)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  window.PKGate = { limit, routeOk };

  if (!window.pkGateOn) return;
  const H = document.documentElement, HOME = '#today?v=2';
  const T = (fr, en) => (!window.PKI18n || PKI18n.lang !== 'en') ? fr : en;
  const onToday = () => /^#(today(\?|$)|app(\/|$))/.test(location.hash);   // the phone app (js/app.js) shows a visitor its Today tab
  const authHash = () => /access_token=|error_description=|[?&]code=/.test(location.hash + location.search);
  const cache = v => { try { if (v) localStorage.setItem('pk-approved', '1'); else localStorage.removeItem('pk-approved'); } catch (_) {} };
  let state = H.classList.contains('pk-public') ? 'guest' : 'open';

  function bar() {
    let el = document.getElementById('pk-gate');
    if (!el) { el = document.createElement('div'); el.id = 'pk-gate'; document.body.prepend(el); }
    const A = window.PKAccount, mail = A && A.user && A.user.email ? A.user.email : '';
    el.innerHTML = `<div class="pk-gate-in"><img src="assets/logo-header-beta.png" alt="PowerKlock" translate="no"><span class="pk-gate-sp"></span>` +
      (state === 'pending'
        ? `<span class="pk-gate-m"><b>${T('Votre compte attend validation.', 'Your account is waiting for approval.')}</b><span>${T('Vous recevrez un e-mail une fois l’accès ouvert', 'You will get an e-mail once access is open')} · ${PK.esc(mail)}</span></span><button type="button" class="pk-gate-out" id="pk-gate-out">${T('Se déconnecter', 'Sign out')}</button>`
        : `<span class="pk-gate-m"><b>${T('Pour en voir plus, connectez-vous.', 'To see more, sign in.')}</b><span>${T('Gratuit. Nouveaux comptes ouverts après validation.', 'Free. New accounts open after approval.')}</span></span><button type="button" class="pk-gate-up" id="pk-gate-up"><span class="pk-gate-lg">${T('Créer un compte', 'Create an account')}</span><span class="pk-gate-sm">${T('Créer un compte', 'Create an account')}</span></button><button type="button" class="pk-gate-go" id="pk-gate-go"><span class="pk-gate-lg">${T('Se connecter', 'Sign in')}</span><span class="pk-gate-sm">${T('Connexion', 'Sign in')}</span></button>`) + '</div>';
    const go = el.querySelector('#pk-gate-go'); if (go) go.addEventListener('click', signIn);
    const up = el.querySelector('#pk-gate-up'); if (up) up.addEventListener('click', () => { if (window.PKDash && PKDash.openAuth) PKDash.openAuth('up'); else signIn(); });
    const out = el.querySelector('#pk-gate-out'); if (out) out.addEventListener('click', () => window.PKAccount && PKAccount.signOut());
  }
  function signIn() { if (window.PKDash && PKDash.openAccount) PKDash.openAccount(); }

  function lock(s) {
    state = s; cache(false);
    // not (or no longer) approved: the public landing page, unless the address still holds a sign-in token
    if (!authHash()) { location.replace('landing.html'); return; }
    H.classList.add('pk-public'); H.removeAttribute('data-theme');
    // back from the e-mail link the address still holds the token for a moment (js/dashboard.js clears it): wait for it
    setTimeout(() => { if (state !== 'open' && !authHash() && !onToday()) location.hash = HOME; expert(0); }, authHash() ? 1500 : 0);
    bar();
  }
  // Today opens on its last view (Quick look by default): a visitor gets Expert, the full page
  function expert(n) {
    if (state === 'open') return;
    const b = [...document.querySelectorAll('#page-morning .pk-views .tab-btn')].find(x => (window.pkEN ? pkEN(x.textContent.trim()) : x.textContent.trim()) === 'Expert');
    if (b) { if (!b.classList.contains('active')) b.click(); return; }
    if (n < 40) setTimeout(() => expert(n + 1), 250);
  }
  function open(approved) {
    const was = state !== 'open';
    // signed in from the public page: menus, beta layout and pages were set up for a visitor when the site opened, so
    // reload once into the full site (the cached approval makes the reload open straight on it, without the bar)
    if (was && approved) {
      cache(true);
      // back from Google or an e-mail link the address still holds the token for a moment (js/dashboard.js clears it)
      let n = 0; const go = () => (authHash() && n++ < 20) ? setTimeout(go, 250) : location.reload();
      go(); return;
    }
    state = 'open'; cache(approved);
    H.classList.remove('pk-public');
    const el = document.getElementById('pk-gate'); if (el) el.remove();
    if (was) { try { if (localStorage.getItem('pk-theme') === 'light') H.setAttribute('data-theme', 'light'); } catch (_) {} }
  }

  async function check() {
    const A = window.PKAccount;
    if (!A || !A.configured) return open(false);
    const u = await A.ready();
    if (!u) return lock('guest');
    let { data, error } = await A.client().from('user_access').select('status, sections').eq('user_id', u.id).maybeSingle();
    if (error && /sections/.test(error.message)) ({ data, error } = await A.client().from('user_access').select('status').eq('user_id', u.id).maybeSingle());   // before migration 026
    if (error) { console.warn('[gate] access not read:', error.message); return open(false); }   // never lock the owner out on a database hiccup
    if (data && data.status === 'approved') { open(true); return limit(data.sections); }
    lock('pending');
  }

  // a visitor stays on Today › Expert: links to other pages open the sign-in instead
  window.addEventListener('hashchange', () => { if (state !== 'open' && !authHash() && !onToday()) location.replace(location.pathname + location.search + HOME); });
  document.addEventListener('click', e => {
    if (state === 'open' || !e.target.closest) return;
    const a = e.target.closest('a[href^="#"], [data-route]');
    if (!a || a.closest('#pk-gate') || a.closest('.pkd-modal')) return;
    e.preventDefault(); e.stopPropagation();
    if (state === 'guest') signIn();
  }, true);

  function start() {
    if (state !== 'open') bar();
    check();
    if (window.PKAccount && PKAccount.onChange) PKAccount.onChange(() => check());
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
