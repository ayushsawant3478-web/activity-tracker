// ─── Config ─────────────────────────────────────────────────────────
const API_BASE = '';  // same origin — served by Flask
const DURATION = 30;
const POLL = 2;

const labels = {
    dev: 'Development (Coding)',
    research: 'Research (Browser)',
    comm: 'Communication (Chat/Mail)',
    other: 'Other/System'
};
const colors = {
    dev: '#4ade80',
    research: '#60a5fa',
    comm: '#fbbf24',
    other: '#5a6484'
};

let sessionId = null;
let currentActivity = 'other';
let elapsed = 0;
let interval = null;
let auditChart = null;
let running = false;

// ─── API helpers ────────────────────────────────────────────────────
async function api(method, path, body = null) {
    const opts = {
        method,
        headers: { 'Content-Type': 'application/json' }
    };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(API_BASE + path, opts);
    return res.json();
}

// ─── Terminal logging ───────────────────────────────────────────────
function log(prefix, text, prefixClass = '') {
    const body = document.getElementById('termBody');
    const cursor = body.querySelector('.cursor');
    if (cursor) cursor.parentElement.remove();

    const line = document.createElement('div');
    line.className = 'log-line';
    line.innerHTML = `<span class="log-prefix ${prefixClass}">${prefix}</span><span class="log-text">${text}</span>`;
    body.appendChild(line);

    const endLine = document.createElement('div');
    endLine.className = 'log-line';
    endLine.innerHTML = `<span class="log-prefix">&gt;</span><span class="log-text"><span class="cursor"></span></span>`;
    body.appendChild(endLine);
    body.scrollTop = body.scrollHeight;
}

// ─── Activity switching ─────────────────────────────────────────────
async function setActivity(key) {
    // Disabled manual switching because the backend is now auto-scanning macOS windows
    log('[!]', `Manual switching disabled. Scanning active windows automatically.`, 'warn');
}

// ─── Live stats update ──────────────────────────────────────────────
function updateLiveStats(timeLogs) {
    document.getElementById('statDev').textContent = timeLogs.dev + 's';
    document.getElementById('statRes').textContent = timeLogs.research + 's';
    document.getElementById('statComm').textContent = timeLogs.comm + 's';
    document.getElementById('statOther').textContent = timeLogs.other + 's';
}

// ─── Start audit ────────────────────────────────────────────────────
async function startAudit() {
    // Create session on server
    const data = await api('POST', '/api/session/start');
    if (!data.success) {
        log('[!]', 'Failed to start session on server.', 'warn');
        return;
    }

    sessionId = data.session.id;
    running = true;
    elapsed = 0;
    currentActivity = 'other';

    // Show UI panels
    document.getElementById('startBtn').style.display = 'none';
    document.getElementById('progressSection').classList.add('visible');
    document.getElementById('liveStats').classList.add('visible');
    document.getElementById('activityPanel').classList.add('visible');
    document.getElementById('resultsPanel').classList.remove('visible');

    updateLiveStats({ dev: 0, research: 0, comm: 0, other: 0 });
    log('[*]', `Session <span style="color:var(--purple)">${sessionId}</span> started on server.`, 'info');
    log('[*]', `Tracking for the next ${DURATION} seconds. Click a category to log your activity!`, 'info');
    setActivity('other');

    // Poll the server every POLL seconds
    interval = setInterval(async () => {
        const tick = await api('POST', `/api/session/${sessionId}/tick`);

        if (!tick.success) {
            clearInterval(interval);
            return;
        }

        elapsed = tick.elapsed;
        updateLiveStats(tick.timeLogs);

        // Update UI with scanned activity
        if (tick.currentActivity && tick.currentActivity !== currentActivity) {
            currentActivity = tick.currentActivity;
            document.querySelectorAll('.activity-btn').forEach(b => b.classList.remove('active'));
            const map = { dev: 'btnDev', research: 'btnRes', comm: 'btnComm', other: 'btnOther' };
            if (map[currentActivity]) {
                document.getElementById(map[currentActivity]).classList.add('active', currentActivity);
            }
            log('[~]', `Auto-detected: <span style="color:${colors[currentActivity]}">${labels[currentActivity]}</span> (App: ${tick.detectedApp})`, '');
        }

        // Show detected app in panel title
        const panelTitle = document.querySelector('.activity-panel-title');
        if (panelTitle) {
            panelTitle.innerHTML = `&#9632;&#xFE0E; SCANNING macOS SYSTEM... Active App: <span style="color:var(--accent)">${tick.detectedApp || 'Idle'}</span>`;
        }

        const pct = (elapsed / DURATION) * 100;
        document.getElementById('progressFill').style.width = pct + '%';
        document.getElementById('progressTime').textContent = `${elapsed} / ${DURATION}s`;

        if (elapsed % 10 === 0 && elapsed < DURATION) {
            log('[~]', `${DURATION - elapsed}s remaining... (Active: ${tick.detectedApp})`, 'warn');
        }

        if (tick.status === 'completed') {
            clearInterval(interval);
            running = false;
            showResults();
        }
    }, POLL * 1000);
}

// ─── Show results ───────────────────────────────────────────────────
async function showResults() {
    log('[*]', 'Audit complete! Fetching report from server...', 'info');

    const data = await api('GET', `/api/session/${sessionId}`);
    const session = data.session;
    const timeLogs = session.timeLogs;
    const total = session.total;

    document.getElementById('activityPanel').classList.remove('visible');
    document.getElementById('resultsPanel').classList.add('visible');

    const dataKeys = Object.keys(timeLogs);
    const dataVals = dataKeys.map(k => timeLogs[k]);
    const dataColors = dataKeys.map(k => colors[k]);

    // Draw chart
    if (auditChart) auditChart.destroy();
    auditChart = new Chart(document.getElementById('auditChart'), {
        type: 'pie',
        data: {
            labels: dataKeys.map(k => labels[k]),
            datasets: [{
                data: dataVals,
                backgroundColor: dataColors,
                borderColor: '#0d0f14',
                borderWidth: 3,
                hoverOffset: 12
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (ctx) => {
                            const pct = total > 0 ? ((ctx.parsed / total) * 100).toFixed(1) : 0;
                            return ` ${ctx.parsed}s  (${pct}%)`;
                        }
                    },
                    bodyFont: { family: 'JetBrains Mono' },
                    backgroundColor: '#1b1f2e',
                    borderColor: '#252a3a',
                    borderWidth: 1,
                    titleColor: '#e2e8f8',
                    bodyColor: '#a0aac8'
                }
            }
        }
    });

    // Build breakdown list
    const list = document.getElementById('breakdownList');
    list.innerHTML = '';
    const sorted = [...dataKeys].sort((a, b) => timeLogs[b] - timeLogs[a]);
    sorted.forEach(k => {
        const pct = total > 0 ? ((timeLogs[k] / total) * 100).toFixed(1) : 0;
        const item = document.createElement('div');
        item.className = 'breakdown-item';
        item.innerHTML = `
            <div class="breakdown-color" style="background:${colors[k]}"></div>
            <div style="flex:1;min-width:0">
                <div style="display:flex;justify-content:space-between;align-items:center">
                    <div class="breakdown-name">${labels[k]}</div>
                    <div>
                        <span class="breakdown-pct" style="color:${colors[k]}">${pct}%</span>
                        <span class="breakdown-time">${timeLogs[k]}s</span>
                    </div>
                </div>
                <div class="breakdown-bar-wrap">
                    <div class="breakdown-bar" style="background:${colors[k]};width:0%" data-target="${pct}%"></div>
                </div>
            </div>`;
        list.appendChild(item);
    });

    requestAnimationFrame(() => requestAnimationFrame(() => {
        document.querySelectorAll('.breakdown-bar').forEach(b => {
            b.style.width = b.dataset.target;
        });
    }));

    const top = sorted[0];
    log('[+]', `Top activity: <span style="color:${colors[top]}">${labels[top]}</span> (${timeLogs[top]}s)`, '');
    log('[+]', 'Report ready. See chart below.', '');
}

// ─── Reset ──────────────────────────────────────────────────────────
async function resetAudit() {
    if (sessionId) {
        await api('DELETE', `/api/session/${sessionId}`);
    }
    sessionId = null;
    elapsed = 0;
    running = false;

    document.getElementById('startBtn').style.display = 'block';
    document.getElementById('progressSection').classList.remove('visible');
    document.getElementById('liveStats').classList.remove('visible');
    document.getElementById('activityPanel').classList.remove('visible');
    document.getElementById('resultsPanel').classList.remove('visible');
    document.getElementById('progressFill').style.width = '0%';
    document.getElementById('progressTime').textContent = '0 / 30s';
    updateLiveStats({ dev: 0, research: 0, comm: 0, other: 0 });

    const body = document.getElementById('termBody');
    body.innerHTML = `
        <div class="log-line"><span class="log-prefix">$</span><span class="log-text">python audit.py</span></div>
        <div class="log-line"><span class="log-prefix info">[*]</span><span class="log-text">Productivity Auditor Ready.</span></div>
        <div class="log-line"><span class="log-prefix info">[*]</span><span class="log-text muted">Press Start to begin a 30-second tracking session.</span></div>
        <div class="log-line"><span class="log-prefix">&gt;</span><span class="log-text"><span class="cursor"></span></span></div>`;

    if (auditChart) { auditChart.destroy(); auditChart = null; }
}
