(function () {
  const grid = document.getElementById('grid');
  let all = [], view = 'all';
  const me = () => (SL.token() ? SL.user() : null);

  async function load() {
    try { all = await SL.api('/groups'); render(); }
    catch (e) { grid.innerHTML = `<div class="empty">${SL.esc(e.message)}</div>`; }
  }

  function render() {
    const q = document.getElementById('q').value.trim().toLowerCase();
    const branch = document.getElementById('branch').value;
    const sort = document.getElementById('sort').value;
    let list = all.filter((g) => {
      if (view === 'mine' && !g.joined) return false;
      if (branch !== 'ALL' && !g.branch.toUpperCase().includes(branch)) return false;
      return !q || [g.title, g.subject_code, g.description, g.created_by, g.location].some((s) => (s || '').toLowerCase().includes(q));
    });
    if (sort === 'pop') list = [...list].sort((a, b) => b.members_count - a.members_count);
    grid.innerHTML = list.length
      ? list.map((g) => SL.groupCard(g, me())).join('')
      : `<div class="empty">${view === 'mine' ? (SL.token() ? "You haven't joined any groups yet." : 'Sign in to see your groups.') : 'No groups match your search.'}</div>`;
  }

  document.getElementById('q').addEventListener('input', SL.debounce(render));
  document.getElementById('branch').addEventListener('change', render);
  document.getElementById('sort').addEventListener('change', render);
  document.getElementById('mine-chips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    view = b.dataset.view;
    document.querySelectorAll('#mine-chips .chip').forEach((c) => c.classList.toggle('on', c === b));
    render();
  });
  SL.bindActions(grid, load);

  document.getElementById('new-group').onclick = () => { if (SL.needLogin('Sign in to start a group')) return; SL.openDialog('group-dialog'); };
  document.getElementById('group-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('g-msg'); msg.textContent = ''; msg.className = 'form-msg';
    try {
      await SL.api('/groups', { method: 'POST', body: {
        title: g('g-title'), subject_code: g('g-code'), branch: g('g-branch'),
        schedule: g('g-sched'), location: g('g-loc'), description: g('g-desc') } });
      e.target.reset(); SL.closeDialog('group-dialog'); SL.toast('Study group published!'); load();
    } catch (err) { msg.textContent = err.message; msg.className = 'form-msg error'; }
  });
  const g = (id) => document.getElementById(id).value.trim();
  load();
})();
