(function () {
  const grid = document.getElementById('grid');
  let all = [], type = '';
  const me = () => (SL.token() ? SL.user() : null);

  async function load() {
    try { all = await SL.api('/resources'); render(); }
    catch (e) { grid.innerHTML = `<div class="empty">${SL.esc(e.message)}</div>`; }
  }
  function render() {
    const q = document.getElementById('q').value.trim().toLowerCase();
    let list = all.filter((r) => (!type || r.resource_type === type) && (!q || [r.title, r.subject_code, r.shared_by].some((s) => (s || '').toLowerCase().includes(q))));
    if (document.getElementById('sort').value === 'top') list = [...list].sort((a, b) => b.likes - a.likes || b.id - a.id);
    grid.innerHTML = list.length ? list.map((r) => SL.resourceCard(r, me())).join('') : '<div class="empty">No resources match. Be the first to share one!</div>';
  }
  document.getElementById('q').addEventListener('input', SL.debounce(render));
  document.getElementById('sort').addEventListener('change', render);
  document.getElementById('type-chips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    type = b.dataset.type;
    document.querySelectorAll('#type-chips .chip').forEach((c) => c.classList.toggle('on', c === b));
    render();
  });
  SL.bindActions(grid, load);

  document.getElementById('new-res').onclick = () => { if (SL.needLogin('Sign in to share a resource')) return; SL.openDialog('res-dialog'); };
  document.getElementById('res-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('r-msg'); msg.textContent = ''; msg.className = 'form-msg';
    const v = (id) => document.getElementById(id).value.trim();
    try {
      await SL.api('/resources', { method: 'POST', body: { title: v('r-title'), subject_code: v('r-code'), resource_type: v('r-type'), link: v('r-link') } });
      e.target.reset(); SL.closeDialog('res-dialog'); SL.toast('Resource added to the vault!'); load();
    } catch (err) { msg.textContent = err.message; msg.className = 'form-msg error'; }
  });
  load();
})();
