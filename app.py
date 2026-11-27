import os
import re
import time
from datetime import datetime
from functools import wraps

from dotenv import load_dotenv
from flask import Flask, g, jsonify, request, send_from_directory
from flask_cors import CORS
from flask_sqlalchemy import SQLAlchemy
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from sqlalchemy import func, inspect, text
from werkzeug.security import check_password_hash, generate_password_hash

load_dotenv()

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
STATIC_DIR = os.path.join(BASE_DIR, 'static')
app = Flask(__name__, static_folder=STATIC_DIR, static_url_path='')

# ---------------------------------------------------------------- configuration
# Anyone can sign up. Addresses on these domains simply get a "campus" badge.
CAMPUS_DOMAINS = [d.strip().lower() for d in os.getenv('CAMPUS_DOMAINS', os.getenv('ALLOWED_DOMAINS', 'iiitl.ac.in')).split(',') if d.strip()]
TOKEN_MAX_AGE = 60 * 60 * 24 * 30  # 30 days

app.config['SECRET_KEY'] = os.getenv('SECRET_KEY', 'change-me-in-production-studyloop')
app.config['SQLALCHEMY_DATABASE_URI'] = os.getenv('DATABASE_URL', f"sqlite:///{os.path.join(BASE_DIR, 'studyloop.db')}")
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['MAX_CONTENT_LENGTH'] = 64 * 1024

# Heroku/Render Postgres compatibility fix
if app.config['SQLALCHEMY_DATABASE_URI'].startswith('postgres://'):
    app.config['SQLALCHEMY_DATABASE_URI'] = app.config['SQLALCHEMY_DATABASE_URI'].replace('postgres://', 'postgresql://', 1)

db = SQLAlchemy(app)
CORS(app)
serializer = URLSafeTimedSerializer(app.config['SECRET_KEY'], salt='studyloop-auth')


# ---------------------------------------------------------------------- models
class User(db.Model):
    __tablename__ = 'user'
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(120), unique=True, nullable=False)
    name = db.Column(db.String(80), nullable=False)
    password_hash = db.Column(db.String(255), nullable=True)
    branch = db.Column(db.String(50), nullable=True)
    batch_year = db.Column(db.Integer, nullable=True)
    campus_id = db.Column(db.String(20), default='iiitl')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    @property
    def is_campus(self):
        return self.email.split('@')[-1].lower() in CAMPUS_DOMAINS

    def to_dict(self):
        return {
            'id': self.id,
            'email': self.email,
            'name': self.name,
            'branch': self.branch,
            'batch_year': self.batch_year,
            'campus_id': self.campus_id,
            'is_campus': self.is_campus,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }


class StudyGroup(db.Model):
    __tablename__ = 'study_group'
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(100), nullable=False)
    subject_code = db.Column(db.String(20), nullable=False)
    branch = db.Column(db.String(50), default='ALL')
    schedule = db.Column(db.String(100), default='Flexible / Online')
    location = db.Column(db.String(100), default='Campus / Online')
    description = db.Column(db.Text, nullable=True)
    members_count = db.Column(db.Integer, default=0)  # baseline members (seed data); real joins live in Membership
    created_by = db.Column(db.String(80), default='Peer')
    owner_id = db.Column(db.Integer, nullable=True)
    campus_id = db.Column(db.String(20), default='iiitl')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)


class Membership(db.Model):
    __tablename__ = 'membership'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, nullable=False, index=True)
    group_id = db.Column(db.Integer, nullable=False, index=True)
    __table_args__ = (db.UniqueConstraint('user_id', 'group_id', name='uq_member'),)


class Resource(db.Model):
    __tablename__ = 'resource'
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(120), nullable=False)
    subject_code = db.Column(db.String(20), nullable=False)
    resource_type = db.Column(db.String(30), default='Notes')
    link = db.Column(db.String(300), nullable=False)
    shared_by = db.Column(db.String(80), default='Student')
    owner_id = db.Column(db.Integer, nullable=True)
    campus_id = db.Column(db.String(20), default='iiitl')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)


class ResourceLike(db.Model):
    __tablename__ = 'resource_like'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, nullable=False, index=True)
    resource_id = db.Column(db.Integer, nullable=False, index=True)
    __table_args__ = (db.UniqueConstraint('user_id', 'resource_id', name='uq_like'),)


# ------------------------------------------------------- startup: schema + seed
def upgrade_old_schema():
    """Add columns that older databases (from the first version) are missing."""
    insp = inspect(db.engine)
    quote = db.engine.dialect.identifier_preparer.quote
    wanted = {
        'user': {'password_hash': 'VARCHAR(255)', 'created_at': 'TIMESTAMP'},
        'study_group': {'owner_id': 'INTEGER', 'created_at': 'TIMESTAMP'},
        'resource': {'owner_id': 'INTEGER', 'created_at': 'TIMESTAMP'},
    }
    for table, cols in wanted.items():
        if not insp.has_table(table):
            continue
        existing = {c['name'] for c in insp.get_columns(table)}
        for col, ddl in cols.items():
            if col not in existing:
                db.session.execute(text(f'ALTER TABLE {quote(table)} ADD COLUMN {quote(col)} {ddl}'))
    db.session.commit()


def seed_initial_data():
    if StudyGroup.query.count() == 0:
        db.session.add_all([
            StudyGroup(title='DSA & Competitive Programming Grind', subject_code='CS201', branch='CS / IT',
                       schedule='Mon, Wed, Fri • 8:30 PM', location='Computer Center Lab 2',
                       description='Solving Codeforces Div 2 C/D problems, dynamic programming patterns, and graph algorithms ahead of technical interviews.',
                       members_count=18, created_by='Aarav Sharma (CS \'27)'),
            StudyGroup(title='Machine Learning & Deep Neural Nets', subject_code='AI302', branch='AI',
                       schedule='Tue, Thu • 7:00 PM', location='Academic Block Room 204',
                       description='Implementing transformers from scratch in PyTorch, reviewing research papers, and preparing mid-sem notes.',
                       members_count=14, created_by='Ananya Verma (AI \'26)'),
            StudyGroup(title='Operating Systems & Concurrency Circle', subject_code='CS204', branch='CS / CSB',
                       schedule='Saturday • 4:00 PM', location='Central Library Reading Hall',
                       description='Deadlocks, memory paging, POSIX threads, and solving previous year end-sem exam papers together.',
                       members_count=11, created_by='Rohan Gupta (CSB \'27)'),
            StudyGroup(title='Database Management & System Design', subject_code='IT205', branch='IT',
                       schedule='Sunday • 5:30 PM', location='Hostel Common Room / Discord',
                       description='Normalization, indexing internals, SQL query optimization, and scalable backend architecture discussions.',
                       members_count=9, created_by='Priya Singh (IT \'27)'),
        ])
    if Resource.query.count() == 0:
        db.session.add_all([
            Resource(title='End-Sem PYQ Archive (2022–2025) with Solutions', subject_code='CS201', resource_type='PYQs',
                     link='https://iiitl.ac.in', shared_by='Academic Council'),
            Resource(title='Complete OS Kernel & Scheduling Handwritten Notes', subject_code='CS204', resource_type='Notes',
                     link='https://iiitl.ac.in', shared_by='Rohan Gupta'),
            Resource(title='Linear Algebra & Optimization Formula Cheatsheet', subject_code='AI302', resource_type='Cheatsheet',
                     link='https://iiitl.ac.in', shared_by='Ananya Verma'),
        ])
    db.session.commit()


with app.app_context():
    db.create_all()
    upgrade_old_schema()
    seed_initial_data()


# --------------------------------------------------------------- auth helpers
EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]{2,}$')
_attempts = {}  # naive in-memory throttle: key -> [timestamps]


def too_many_attempts(key, limit=8, window=600):
    now = time.time()
    hits = [t for t in _attempts.get(key, []) if now - t < window]
    _attempts[key] = hits
    return len(hits) >= limit


def record_attempt(key):
    _attempts.setdefault(key, []).append(time.time())


def make_token(user):
    return serializer.dumps({'uid': user.id})


def user_from_request():
    header = request.headers.get('Authorization', '')
    if not header.startswith('Bearer '):
        return None
    try:
        data = serializer.loads(header[7:].strip(), max_age=TOKEN_MAX_AGE)
    except (BadSignature, SignatureExpired):
        return None
    return db.session.get(User, data.get('uid'))


def optional_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        g.user = user_from_request()
        return fn(*args, **kwargs)
    return wrapper


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        g.user = user_from_request()
        if g.user is None:
            return jsonify({'error': 'Please sign in to continue.'}), 401
        return fn(*args, **kwargs)
    return wrapper


def clean(value, limit):
    return (value or '').strip()[:limit]


def auth_payload(user):
    return {'status': 'success', 'token': make_token(user), 'user': user.to_dict()}


# ------------------------------------------------------------------ auth API
@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json(silent=True) or {}
    email = clean(data.get('email'), 120).lower()
    name = clean(data.get('name'), 80)
    password = data.get('password') or ''
    branch = clean(data.get('branch'), 50) or None
    try:
        batch_year = int(data.get('batch_year')) if data.get('batch_year') else None
    except (TypeError, ValueError):
        batch_year = None

    if not name:
        return jsonify({'error': 'Please enter your name.'}), 400
    if not EMAIL_RE.match(email):
        return jsonify({'error': 'Please enter a valid email address.'}), 400
    if len(password) < 8:
        return jsonify({'error': 'Password must be at least 8 characters.'}), 400

    user = User.query.filter_by(email=email).first()
    if user and user.password_hash:
        return jsonify({'error': 'An account with this email already exists. Try signing in.'}), 409
    if user is None:
        user = User(email=email, campus_id=clean(data.get('campus_id'), 20) or 'iiitl')
        db.session.add(user)
    # (an old account created before passwords existed is "claimed" here)
    user.name = name
    user.branch = branch
    user.batch_year = batch_year
    user.password_hash = generate_password_hash(password)
    db.session.commit()
    return jsonify(auth_payload(user)), 201


@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json(silent=True) or {}
    email = clean(data.get('email'), 120).lower()
    password = data.get('password') or ''
    key = f"{request.remote_addr}|{email}"
    if too_many_attempts(key):
        return jsonify({'error': 'Too many attempts. Please wait a few minutes and try again.'}), 429

    user = User.query.filter_by(email=email).first()
    if user and not user.password_hash:
        return jsonify({'error': 'This account was created before passwords existed. Use "Create account" with the same email to set one.'}), 400
    if not user or not check_password_hash(user.password_hash, password):
        record_attempt(key)
        return jsonify({'error': 'Incorrect email or password.'}), 401
    _attempts.pop(key, None)
    return jsonify(auth_payload(user))


@app.route('/api/auth/me', methods=['GET'])
@login_required
def me():
    return jsonify({'user': g.user.to_dict()})


@app.route('/api/auth/me', methods=['PUT'])
@login_required
def update_me():
    data = request.get_json(silent=True) or {}
    name = clean(data.get('name'), 80)
    if name:
        g.user.name = name
    if 'branch' in data:
        g.user.branch = clean(data.get('branch'), 50) or None
    if 'batch_year' in data:
        try:
            g.user.batch_year = int(data['batch_year']) if data['batch_year'] else None
        except (TypeError, ValueError):
            return jsonify({'error': 'Batch year must be a number.'}), 400
    db.session.commit()
    return jsonify({'status': 'success', 'user': g.user.to_dict()})


@app.route('/api/auth/password', methods=['POST'])
@login_required
def change_password():
    data = request.get_json(silent=True) or {}
    if not check_password_hash(g.user.password_hash or '', data.get('current_password') or ''):
        return jsonify({'error': 'Current password is incorrect.'}), 403
    new = data.get('new_password') or ''
    if len(new) < 8:
        return jsonify({'error': 'New password must be at least 8 characters.'}), 400
    g.user.password_hash = generate_password_hash(new)
    db.session.commit()
    return jsonify({'status': 'success'})


# ------------------------------------------------------------------ groups API
def group_dict(group, member_counts, joined_ids):
    return {
        'id': group.id,
        'title': group.title,
        'subject_code': group.subject_code,
        'branch': group.branch,
        'schedule': group.schedule,
        'location': group.location,
        'description': group.description,
        'members_count': (group.members_count or 0) + member_counts.get(group.id, 0),
        'created_by': group.created_by,
        'owner_id': group.owner_id,
        'joined': group.id in joined_ids,
        'created_at': group.created_at.isoformat() if group.created_at else None,
    }


def serialize_groups(groups, user):
    ids = [x.id for x in groups]
    counts = {}
    joined = set()
    if ids:
        counts = dict(db.session.query(Membership.group_id, func.count(Membership.id))
                      .filter(Membership.group_id.in_(ids)).group_by(Membership.group_id).all())
        if user:
            joined = {m.group_id for m in Membership.query.filter(Membership.user_id == user.id, Membership.group_id.in_(ids)).all()}
    return [group_dict(x, counts, joined) for x in groups]


@app.route('/api/groups', methods=['GET'])
@optional_auth
def get_groups():
    groups = StudyGroup.query.order_by(StudyGroup.id.desc()).all()
    return jsonify(serialize_groups(groups, g.user))


@app.route('/api/groups', methods=['POST'])
@login_required
def create_group():
    data = request.get_json(silent=True) or {}
    title = clean(data.get('title'), 100)
    subject_code = clean(data.get('subject_code'), 20).upper()
    if not title or not subject_code:
        return jsonify({'error': 'Title and Subject Code are required.'}), 400

    group = StudyGroup(
        title=title, subject_code=subject_code,
        branch=clean(data.get('branch'), 50) or 'ALL',
        schedule=clean(data.get('schedule'), 100) or 'Flexible / Evening',
        location=clean(data.get('location'), 100) or 'Campus / Online',
        description=clean(data.get('description'), 1000),
        members_count=0,
        created_by=g.user.name + (f' ({g.user.branch})' if g.user.branch else ''),
        owner_id=g.user.id,
    )
    db.session.add(group)
    db.session.flush()
    db.session.add(Membership(user_id=g.user.id, group_id=group.id))
    db.session.commit()
    return jsonify({'status': 'success', 'id': group.id}), 201


@app.route('/api/groups/<int:group_id>/join', methods=['POST'])
@login_required
def join_group(group_id):
    group = db.get_or_404(StudyGroup, group_id)
    if not Membership.query.filter_by(user_id=g.user.id, group_id=group.id).first():
        db.session.add(Membership(user_id=g.user.id, group_id=group.id))
        db.session.commit()
    return jsonify(serialize_groups([group], g.user)[0])


@app.route('/api/groups/<int:group_id>/leave', methods=['POST'])
@login_required
def leave_group(group_id):
    group = db.get_or_404(StudyGroup, group_id)
    Membership.query.filter_by(user_id=g.user.id, group_id=group.id).delete()
    db.session.commit()
    return jsonify(serialize_groups([group], g.user)[0])


@app.route('/api/groups/<int:group_id>', methods=['DELETE'])
@login_required
def delete_group(group_id):
    group = db.get_or_404(StudyGroup, group_id)
    if group.owner_id != g.user.id:
        return jsonify({'error': 'Only the creator can delete this group.'}), 403
    Membership.query.filter_by(group_id=group.id).delete()
    db.session.delete(group)
    db.session.commit()
    return jsonify({'status': 'success'})


# -------------------------------------------------------------- resources API
def serialize_resources(resources, user):
    ids = [r.id for r in resources]
    counts, liked = {}, set()
    if ids:
        counts = dict(db.session.query(ResourceLike.resource_id, func.count(ResourceLike.id))
                      .filter(ResourceLike.resource_id.in_(ids)).group_by(ResourceLike.resource_id).all())
        if user:
            liked = {l.resource_id for l in ResourceLike.query.filter(ResourceLike.user_id == user.id, ResourceLike.resource_id.in_(ids)).all()}
    return [{
        'id': r.id, 'title': r.title, 'subject_code': r.subject_code, 'resource_type': r.resource_type,
        'link': r.link, 'shared_by': r.shared_by, 'owner_id': r.owner_id,
        'likes': counts.get(r.id, 0), 'liked': r.id in liked,
        'created_at': r.created_at.isoformat() if r.created_at else None,
    } for r in resources]


@app.route('/api/resources', methods=['GET'])
@optional_auth
def get_resources():
    resources = Resource.query.order_by(Resource.id.desc()).all()
    return jsonify(serialize_resources(resources, g.user))


@app.route('/api/resources', methods=['POST'])
@login_required
def add_resource():
    data = request.get_json(silent=True) or {}
    title = clean(data.get('title'), 120)
    subject_code = clean(data.get('subject_code'), 20).upper()
    link = clean(data.get('link'), 300)
    if not title or not subject_code or not link:
        return jsonify({'error': 'Title, Subject Code, and Resource Link are required.'}), 400
    if not re.match(r'^https?://', link, re.I):
        return jsonify({'error': 'Link must start with http:// or https://'}), 400
    rtype = clean(data.get('resource_type'), 30)
    if rtype not in ('Notes', 'PYQs', 'Slides', 'Cheatsheet'):
        rtype = 'Notes'
    res = Resource(title=title, subject_code=subject_code, resource_type=rtype, link=link,
                   shared_by=g.user.name, owner_id=g.user.id)
    db.session.add(res)
    db.session.commit()
    return jsonify({'status': 'success', 'id': res.id}), 201


@app.route('/api/resources/<int:res_id>/like', methods=['POST'])
@login_required
def toggle_like(res_id):
    res = db.get_or_404(Resource, res_id)
    existing = ResourceLike.query.filter_by(user_id=g.user.id, resource_id=res.id).first()
    if existing:
        db.session.delete(existing)
    else:
        db.session.add(ResourceLike(user_id=g.user.id, resource_id=res.id))
    db.session.commit()
    return jsonify(serialize_resources([res], g.user)[0])


@app.route('/api/resources/<int:res_id>', methods=['DELETE'])
@login_required
def delete_resource(res_id):
    res = db.get_or_404(Resource, res_id)
    if res.owner_id != g.user.id:
        return jsonify({'error': 'Only the uploader can delete this resource.'}), 403
    ResourceLike.query.filter_by(resource_id=res.id).delete()
    db.session.delete(res)
    db.session.commit()
    return jsonify({'status': 'success'})


# ------------------------------------------------------------ stats / profile
@app.route('/api/stats')
def stats():
    return jsonify({
        'groups': StudyGroup.query.count(),
        'resources': Resource.query.count(),
        'students': User.query.filter(User.password_hash.isnot(None)).count(),
    })


@app.route('/api/me/activity')
@login_required
def my_activity():
    joined_ids = [m.group_id for m in Membership.query.filter_by(user_id=g.user.id).all()]
    joined = StudyGroup.query.filter(StudyGroup.id.in_(joined_ids)).order_by(StudyGroup.id.desc()).all() if joined_ids else []
    uploads = Resource.query.filter_by(owner_id=g.user.id).order_by(Resource.id.desc()).all()
    return jsonify({
        'groups': serialize_groups(joined, g.user),
        'resources': serialize_resources(uploads, g.user),
    })


@app.errorhandler(404)
def not_found(err):
    if request.path.startswith('/api/'):
        return jsonify({'error': 'Not found'}), 404
    return send_from_directory(STATIC_DIR, '404.html'), 404


# ------------------------------------------------------------------- pages
PAGES = {'': 'index.html', 'groups': 'groups.html', 'resources': 'resources.html',
         'login': 'login.html', 'profile': 'profile.html', 'about': 'about.html'}


def _page(filename):
    return lambda: send_from_directory(STATIC_DIR, filename)


for slug, filename in PAGES.items():
    app.add_url_rule('/' + slug, endpoint='page_' + (slug or 'home'), view_func=_page(filename))


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=os.getenv('FLASK_DEBUG') == '1')
