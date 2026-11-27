(function () {
  const params = new URLSearchParams(location.search);
  let next = params.get('next') || '/';
  if (!/^\/(?!\/)/.test(next)) next = '/';  // only same-site paths

  const tabIn = document.getElementById('tab-in'), tabUp = document.getElementById('tab-up');
  const formIn = document.getElementById('signin-form'), formUp = document.getElementById('signup-form');
  function mode(m) {
    const up = m === 'signup';
    tabIn.classList.toggle('on', !up); tabUp.classList.toggle('on', up);
    formIn.classList.toggle('hidden', up); formUp.classList.toggle('hidden', !up);
  }
  tabIn.onclick = () => mode('signin'); tabUp.onclick = () => mode('signup');
  mode(params.get('mode') === 'signup' ? 'signup' : 'signin');

  // already signed in? verify the token and move on
  if (SL.token()) SL.api('/auth/me').then(() => (location.replace(next))).catch(() => {});

  document.querySelectorAll('.pw-toggle').forEach((b) => b.addEventListener('click', () => {
    const input = document.getElementById(b.dataset.for);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show';
  }));

  // password strength
  const meter = document.getElementById('meter'), hint = document.getElementById('pw-hint');
  document.getElementById('su-pw').addEventListener('input', (e) => {
    const p = e.target.value;
    let s = 0;
    if (p.length >= 8) s++; if (p.length >= 12) s++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p)) s++;
    meter.style.width = (p ? Math.max(s, 1) * 20 : 0) + '%';
    meter.style.background = s <= 2 ? 'var(--danger)' : s <= 3 ? '#d99a1c' : 'var(--green)';
    hint.textContent = p.length < 8 ? 'At least 8 characters.' : ['', 'Weak', 'Okay', 'Good', 'Strong', 'Excellent'][s] || 'Strong';
  });

  async function submit(form, msgId, path, body) {
    const msg = document.getElementById(msgId), btn = form.querySelector('button[type=submit]');
    msg.textContent = ''; msg.className = 'form-msg'; btn.disabled = true;
    try {
      const data = await SL.api(path, { method: 'POST', body });
      SL.setSession(data.token, data.user);
      msg.textContent = `Welcome, ${data.user.name}! Redirecting…`; msg.className = 'form-msg ok';
      setTimeout(() => (location.href = next), 500);
    } catch (err) { msg.textContent = err.message; msg.className = 'form-msg error'; btn.disabled = false; }
  }

  const val = (id) => document.getElementById(id).value;
  formIn.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!val('si-email').trim() || !val('si-pw')) { const m = document.getElementById('si-msg'); m.textContent = 'Enter your email and password.'; m.className = 'form-msg error'; return; }
    submit(formIn, 'si-msg', '/auth/login', { email: val('si-email').trim(), password: val('si-pw') });
  });
  formUp.addEventListener('submit', (e) => {
    e.preventDefault();
    submit(formUp, 'su-msg', '/auth/register', {
      name: val('su-name').trim(), email: val('su-email').trim(), password: val('su-pw'),
      branch: val('su-branch'), batch_year: val('su-batch'),
    });
  });
})();
