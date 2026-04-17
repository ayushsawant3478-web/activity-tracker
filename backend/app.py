from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import time, random, string, os, threading, subprocess

app = Flask(__name__, static_folder=os.path.join('..', 'frontend'), static_url_path='')
CORS(app)

# ─── In-memory session store ────────────────────────────────────────
sessions = {}

def get_active_app_name():
    try:
        asn = subprocess.check_output(['lsappinfo', 'front']).decode('utf-8').strip()
        info = subprocess.check_output(['lsappinfo', 'info', '-only', 'name', asn]).decode('utf-8').strip()
        # info looks like: "LSDisplayName"="Google Chrome"
        if '"LSDisplayName"="' in info:
            return info.split('"LSDisplayName"="')[1].strip('"')
        return "Unknown"
    except Exception:
        return "Unknown"

def categorize_app(app_name):
    app_name_lower = app_name.lower()
    if any(x in app_name_lower for x in ['code', 'iterm', 'terminal', 'charm', 'cursor', 'xcode', 'sublime', 'intellij']):
        return 'dev'
    if any(x in app_name_lower for x in ['chrome', 'safari', 'firefox', 'edge', 'brave', 'arc', 'antigravity', 'chromium']):
        return 'research'
    if any(x in app_name_lower for x in ['slack', 'mail', 'whatsapp', 'teams', 'discord', 'zoom', 'messages']):
        return 'comm'
    return 'other'

def generate_id():
    return ''.join(random.choices(string.ascii_lowercase + string.digits, k=10))


# ─── API Routes ─────────────────────────────────────────────────────

@app.route('/api/health', methods=['GET'])
def health():
    return jsonify(status='ok')


@app.route('/api/session/start', methods=['POST'])
def start_session():
    """Create a new 30-second audit session."""
    sid = generate_id()
    sessions[sid] = {
        'id': sid,
        'startedAt': time.time(),
        'duration': 30,
        'pollInterval': 2,
        'timeLogs': {'dev': 0, 'research': 0, 'comm': 0, 'other': 0},
        'currentActivity': 'other',
        'elapsed': 0,
        'status': 'running',
        'activityHistory': []
    }
    print(f'[+] Session started: {sid}')
    return jsonify(success=True, session=sessions[sid])


@app.route('/api/session/<sid>/activity', methods=['POST'])
def switch_activity(sid):
    """Switch the current activity for a running session."""
    session = sessions.get(sid)
    if not session:
        return jsonify(error='Session not found'), 404
    if session['status'] != 'running':
        return jsonify(error='Session is not running'), 400

    data = request.get_json()
    activity = data.get('activity')
    if activity not in ('dev', 'research', 'comm', 'other'):
        return jsonify(error='Invalid activity type'), 400

    session['currentActivity'] = activity
    session['activityHistory'].append({
        'activity': activity,
        'timestamp': time.time()
    })
    print(f'[~] Session {sid}: switched to {activity}')
    return jsonify(success=True, currentActivity=activity)


@app.route('/api/session/<sid>/tick', methods=['POST'])
def tick(sid):
    """Record a poll tick (called every POLL seconds by the frontend)."""
    session = sessions.get(sid)
    if not session:
        return jsonify(error='Session not found'), 404
    if session['status'] != 'running':
        return jsonify(error='Session is not running'), 400
    
    # Auto-detect active app
    app_name = get_active_app_name()
    category = categorize_app(app_name)
    
    # Optional: Log history when the activity changes
    if category != session['currentActivity']:
        session['activityHistory'].append({
            'activity': category,
            'app_name': app_name,
            'timestamp': time.time()
        })
        print(f'[~] Auto-switched to {category} (App: {app_name})')
        session['currentActivity'] = category

    session['elapsed'] += session['pollInterval']
    session['timeLogs'][session['currentActivity']] += session['pollInterval']

    if session['elapsed'] >= session['duration']:
        session['status'] = 'completed'
        print(f'[✓] Session {sid}: completed')

    return jsonify(
        success=True,
        elapsed=session['elapsed'],
        duration=session['duration'],
        timeLogs=session['timeLogs'],
        currentActivity=session['currentActivity'],
        detectedApp=app_name,
        status=session['status']
    )


@app.route('/api/session/<sid>', methods=['GET'])
def get_session(sid):
    """Get full session data (for results)."""
    session = sessions.get(sid)
    if not session:
        return jsonify(error='Session not found'), 404

    total = sum(session['timeLogs'].values())
    percentages = {}
    for key, val in session['timeLogs'].items():
        percentages[key] = round((val / total) * 100, 1) if total > 0 else 0

    return jsonify(success=True, session={**session, 'total': total, 'percentages': percentages})


@app.route('/api/session/<sid>', methods=['DELETE'])
def delete_session(sid):
    """Delete a session."""
    if sid in sessions:
        del sessions[sid]
        print(f'[x] Session deleted: {sid}')
    return jsonify(success=True)


# ─── Serve frontend ─────────────────────────────────────────────────

@app.route('/')
def index():
    return send_from_directory(app.static_folder, 'index.html')


# ─── Run ─────────────────────────────────────────────────────────────

if __name__ == '__main__':
    print('')
    print('  ╔══════════════════════════════════════════╗')
    print('  ║   Employee Activity Audit — Server       ║')
    print('  ║   Running on http://localhost:5050        ║')
    print('  ╚══════════════════════════════════════════╝')
    print('')
    app.run(host='0.0.0.0', debug=True, port=5050)
