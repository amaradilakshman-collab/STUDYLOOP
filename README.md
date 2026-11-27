# StudyLoop

Peer study groups and a notes/PYQ vault. **Open to everyone** — sign up with any email (Gmail, Outlook, college…) and a password. `@iiitl.ac.in` addresses just get a "Campus email" badge.

## What's new
- **Login fixed**: email + password accounts (hashed), signed 30-day tokens, no domain restriction, login throttling.
- Pages: Home, Study Groups, Resource Vault, Login/Sign up, Profile, About & FAQ, 404.
- Join/leave groups (tracked per user), upvote resources, delete your own posts, search/filter/sort.
- Light/dark theme, fully responsive.
- Old databases upgrade automatically on start. Early users can "Create account" with the same email to set a password.

## Local setup
```bash
python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
python app.py        # http://localhost:5000
```

## Deploy on Render
Build: `pip install -r requirements.txt` · Start: `gunicorn app:app`
**Set `SECRET_KEY`** (and `DATABASE_URL` for Postgres) in Environment variables.

## Layout
`app.py` API + page routes · `static/*.html` pages · `static/css/style.css` · `static/js/` (common.js shared; one script per page)
