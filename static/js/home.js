(async function () {
  const me = SL.user();
  if (SL.token() && me) {
    const cta = document.getElementById('cta-join');
    cta.textContent = 'Start a study group'; cta.href = '/groups';
  }
  try {
    const [stats, groups, resources] = await Promise.all([SL.api('/stats'), SL.api('/groups'), SL.api('/resources')]);
    document.getElementById('stat-groups').textContent = stats.groups;
    document.getElementById('stat-resources').textContent = stats.resources;
    document.getElementById('stat-students').textContent = stats.students;
    const gEl = document.getElementById('home-groups');
    gEl.innerHTML = groups.slice(0, 3).map((g) => SL.groupCard(g, me)).join('') || '<div class="empty">No groups yet — start the first one!</div>';
    const rEl = document.getElementById('home-resources');
    rEl.innerHTML = resources.slice(0, 3).map((r) => SL.resourceCard(r, me)).join('') || '<div class="empty">Nothing shared yet.</div>';
    const reload = () => location.reload();
    SL.bindActions(gEl, reload); SL.bindActions(rEl, reload);
  } catch (e) {
    ['home-groups', 'home-resources'].forEach((id) => (document.getElementById(id).innerHTML = `<div class="empty">${SL.esc(e.message)}</div>`));
  }
})();
