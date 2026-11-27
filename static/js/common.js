/* StudyLoop shared helpers: API, auth session, header/footer, toast, theme. */
(function () {
  const TOKEN_KEY = 'studyloop_token';
  const USER_KEY = 'studyloop_user';

  const safeGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const safeSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const safeDel = (k) => { try { localStorage.removeItem(k); } catch (e) {} };

  // ---- theme (applied immediately to avoid a flash)
  const savedTheme = safeGet('studyloop_theme');
  const prefersDark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = savedTheme || (prefersDark ? 'dark' : 'light');

  const SL = (window.SL = {});

  // ---- utils
  SL.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  SL.safeUrl = (u) => (/^https?:\/\//i.test(String(u).trim()) ? String(u).trim() : '#');
  SL.initials = (name) => (String(name || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('') || '?').toUpperCase();
  SL.color = (name) => {
    const palette = ['#d6451f', '#1f6b52', '#2c4f9e', '#8a4fa0', '#b07d12', '#0f7c8a'];
    let h = 0;
    for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return palette[h % palette.length];
  };
  SL.avatar = (name) => `<span class="avatar" style="background:${SL.color(name)}">${SL.esc(SL.initials(name))}</span>`;
  SL.debounce = (fn, ms = 180) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  let toastTimer;
  SL.toast = (msg) => {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  };

  // ---- session
  SL.token = () => safeGet(TOKEN_KEY);
  SL.user = () => { try { return JSON.parse(safeGet(USER_KEY) || 'null'); } catch (e) { return null; } };
  SL.setSession = (token, user) => { safeSet(TOKEN_KEY, token); safeSet(USER_KEY, JSON.stringify(user)); };
  SL.setUser = (user) => safeSet(USER_KEY, JSON.stringify(user));
  SL.clearSession = () => { safeDel(TOKEN_KEY); safeDel(USER_KEY); };
  SL.logout = () => { SL.clearSession(); SL.toast('Signed out'); setTimeout(() => (location.href = '/'), 400); };

  // ---- API
  SL.api = async (path, opts = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (SL.token()) headers.Authorization = 'Bearer ' + SL.token();
    let res;
    try {
      res = await fetch('/api' + path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    } catch (e) {
      throw new Error('Network error — please check your connection.');
    }
    let data = {};
    try { data = await res.json(); } catch (e) {}
    if (res.status === 401 && SL.token()) { SL.clearSession(); }
    if (!res.ok) { const err = new Error(data.error || 'Something went wrong.'); err.status = res.status; throw err; }
    return data;
  };

  // Redirects to the login page if nobody is signed in. Returns true when signed in.
  SL.requireAuth = () => {
    if (SL.token()) return true;
    location.href = '/login?next=' + encodeURIComponent(location.pathname);
    return false;
  };
  // For action buttons: prompts login instead of failing silently.
  SL.needLogin = (msg) => {
    if (SL.token()) return false;
    SL.toast(msg || 'Please sign in first');
    setTimeout(() => (location.href = '/login?next=' + encodeURIComponent(location.pathname)), 900);
    return true;
  };

  // ---- chrome
  const NAV = [['/', 'Home'], ['/groups', 'Study Groups'], ['/resources', 'Resource Vault'], ['/about', 'About']];
  const LOGO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 1 8 8"/><path d="M4 12l3-3M4 12l3 3"/></svg>';

  SL.renderChrome = (active) => {
    const u = SL.token() ? SL.user() : null;
    const links = NAV.map(([href, label]) => `<a href="${href}" class="${href === active ? 'active' : ''}">${label}</a>`).join('');
    const right = u
      ? `<a class="user-menu" href="/profile" title="Your profile">${SL.avatar(u.name)}<span class="uname">${SL.esc(u.name.split(' ')[0])}</span></a>
         <button class="btn btn-ghost btn-sm" id="logout-btn">Sign out</button>`
      : `<a class="btn btn-ghost btn-sm" href="/login">Sign in</a><a class="btn btn-primary btn-sm" href="/login?mode=signup">Join free</a>`;
    const header = document.getElementById('site-header');
    if (header) {
      header.className = 'site-header';
      header.innerHTML = `<div class="container nav">
        <a class="brand" href="/"><span class="brand-mark">${LOGO}</span>StudyLoop</a>
        <nav class="nav-links" id="nav-links" aria-label="Main">${links}</nav>
        <div class="nav-right">
          <button class="icon-btn" id="theme-btn" aria-label="Toggle dark mode" title="Toggle theme"></button>
          ${right}
          <button class="icon-btn menu-toggle" id="menu-btn" aria-label="Menu">☰</button>
        </div></div>`;
      const themeBtn = document.getElementById('theme-btn');
      const paint = () => (themeBtn.textContent = document.documentElement.dataset.theme === 'dark' ? '☀' : '☾');
      paint();
      themeBtn.onclick = () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next; safeSet('studyloop_theme', next); paint();
      };
      document.getElementById('menu-btn').onclick = () => document.getElementById('nav-links').classList.toggle('open');
      const lo = document.getElementById('logout-btn');
      if (lo) lo.onclick = SL.logout;
    }
    const footer = document.getElementById('site-footer');
    if (footer) {
      footer.className = 'site-footer';
      footer.innerHTML = `<div class="container foot">
        <span>© ${new Date().getFullYear()} StudyLoop — study together, graduate together.</span>
        <nav><a href="/groups">Study Groups</a><a href="/resources">Resource Vault</a><a href="/about">About &amp; FAQ</a><a href="/login">Account</a></nav></div>`;
    }
  };

  // ---- generic dialog helpers
  SL.openDialog = (id) => { const d = document.getElementById(id); if (d && !d.open) d.showModal(); };
  SL.closeDialog = (id) => { const d = document.getElementById(id); if (d && d.open) d.close(); };
  document.addEventListener('click', (e) => {
    const closer = e.target.closest('[data-close]');
    if (closer) SL.closeDialog(closer.dataset.close);
    if (e.target.tagName === 'DIALOG') e.target.close(); // click on backdrop
  });

  SL.formatDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso + (iso.endsWith('Z') ? '' : 'Z'));
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // ---- shared card renderers
  SL.groupCard = (g, me) => {
    const mine = me && g.owner_id === me.id;
    const action = g.joined
      ? `<button class="btn btn-ghost btn-sm" data-leave="${g.id}">Leave</button>`
      : `<button class="btn btn-dark btn-sm" data-join="${g.id}">Join group</button>`;
    return `<article class="card">
      <div class="badges"><span class="badge">${SL.esc(g.subject_code)}</span><span class="badge green">${SL.esc(g.branch)}</span>${g.joined ? '<span class="badge type">Joined</span>' : ''}</div>
      <h3>${SL.esc(g.title)}</h3>
      <p>${SL.esc(g.description || 'No description yet.')}</p>
      <div class="meta"><span>🕒 ${SL.esc(g.schedule)}</span><span>📍 ${SL.esc(g.location)}</span></div>
      <div class="card-foot"><span>👥 ${g.members_count} member${g.members_count === 1 ? '' : 's'} · ${SL.esc(g.created_by)}</span>
      <span class="card-actions">${mine ? `<button class="btn btn-danger btn-sm" data-delete-group="${g.id}">Delete</button>` : ''}${action}</span></div>
    </article>`;
  };

  SL.resourceCard = (r, me) => {
    const mine = me && r.owner_id === me.id;
    return `<article class="card">
      <div class="badges"><span class="badge">${SL.esc(r.subject_code)}</span><span class="badge type">${SL.esc(r.resource_type)}</span></div>
      <h3>${SL.esc(r.title)}</h3>
      <div class="card-foot"><span>By ${SL.esc(r.shared_by || 'Student')}</span>
      <span class="card-actions">
        ${mine ? `<button class="btn btn-danger btn-sm" data-delete-res="${r.id}">Delete</button>` : ''}
        <button class="btn btn-ghost btn-sm like-btn ${r.liked ? 'on' : ''}" data-like="${r.id}" aria-pressed="${r.liked}" aria-label="Upvote">▲ ${r.likes}</button>
        <a class="btn btn-dark btn-sm" href="${SL.esc(SL.safeUrl(r.link))}" target="_blank" rel="noopener noreferrer">Open ↗</a>
      </span></div>
    </article>`;
  };

  // Wire up join/leave/delete/like buttons inside a container; `reload` refreshes the list.
  SL.bindActions = (container, reload) => {
    container.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      try {
        if (b.dataset.join) { if (SL.needLogin('Sign in to join a group')) return; await SL.api(`/groups/${b.dataset.join}/join`, { method: 'POST' }); SL.toast('You joined the group 🎉'); }
        else if (b.dataset.leave) { await SL.api(`/groups/${b.dataset.leave}/leave`, { method: 'POST' }); SL.toast('You left the group'); }
        else if (b.dataset.deleteGroup) { if (!confirm('Delete this study group for everyone?')) return; await SL.api(`/groups/${b.dataset.deleteGroup}`, { method: 'DELETE' }); SL.toast('Group deleted'); }
        else if (b.dataset.like) { if (SL.needLogin('Sign in to upvote')) return; await SL.api(`/resources/${b.dataset.like}/like`, { method: 'POST' }); }
        else if (b.dataset.deleteRes) { if (!confirm('Delete this resource?')) return; await SL.api(`/resources/${b.dataset.deleteRes}`, { method: 'DELETE' }); SL.toast('Resource deleted'); }
        else return;
        reload();
      } catch (err) { SL.toast(err.message); }
    });
  };
})();
