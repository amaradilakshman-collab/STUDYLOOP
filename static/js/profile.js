(async function () {
  if (!SL.requireAuth()) return;
  let me;
  try { me = (await SL.api('/auth/me')).user; SL.setUser(me); }
  catch (e) { location.href = '/login?next=/profile'; return; }

  const $ = (id) => document.getElementById(id);
  function paintWho() {
    $('who').innerHTML = `${SL.avatar(me.name)}<div><h3>${SL.esc(me.name)}</h3><div class="muted" style="font-size:.88rem">${SL.esc(me.email)}</div>
      ${me.is_campus ? '<span class="badge green">Campus email</span>' : ''}</div>`;
    $('p-name').value = me.name; $('p-branch').value = me.branch || ''; $('p-batch').value = me.batch_year || '';
  }
  paintWho();

  async function loadActivity() {
    const a = await SL.api('/me/activity');
    $('n-groups').textContent = a.groups.length; $('n-res').textContent = a.resources.length;
    $('my-groups').innerHTML = a.groups.length ? a.groups.map((g) => `<div class="list-item"><div><b>${SL.esc(g.title)}</b><small>${SL.esc(g.subject_code)} · ${SL.esc(g.schedule)}</small></div><button class="btn btn-ghost btn-sm" data-leave="${g.id}">Leave</button></div>`).join('')
      : '<div class="empty">You haven\'t joined a group yet. <a href="/groups"><b>Browse groups →</b></a></div>';
    $('my-res').innerHTML = a.resources.length ? a.resources.map((r) => `<div class="list-item"><div><b>${SL.esc(r.title)}</b><small>${SL.esc(r.subject_code)} · ${SL.esc(r.resource_type)} · ▲ ${r.likes}</small></div><button class="btn btn-danger btn-sm" data-delete-res="${r.id}">Delete</button></div>`).join('')
      : '<div class="empty">Nothing uploaded yet. <a href="/resources"><b>Share a resource →</b></a></div>';
  }
  SL.bindActions($('my-groups'), loadActivity); SL.bindActions($('my-res'), loadActivity);
  loadActivity().catch((e) => SL.toast(e.message));

  const flash = (el, text, ok) => { el.textContent = text; el.className = 'form-msg ' + (ok ? 'ok' : 'error'); };
  $('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const d = await SL.api('/auth/me', { method: 'PUT', body: { name: $('p-name').value.trim(), branch: $('p-branch').value, batch_year: $('p-batch').value } });
      me = d.user; SL.setUser(me); paintWho(); flash($('p-msg'), 'Profile saved.', true); SL.renderChrome('');
    } catch (err) { flash($('p-msg'), err.message, false); }
  });
  $('pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await SL.api('/auth/password', { method: 'POST', body: { current_password: $('cp-old').value, new_password: $('cp-new').value } });
      e.target.reset(); flash($('cp-msg'), 'Password updated.', true);
    } catch (err) { flash($('cp-msg'), err.message, false); }
  });
  $('signout').onclick = SL.logout;
})();
