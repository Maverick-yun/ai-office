/* ============================================================
   AI OFFICE — app.js
   피클 · 뮤즈 · 듀엣이 함께 쓰는 공동 사무실
   GitHub Pages(정적 호스팅) + Firebase Firestore(실시간 동기화)
   ============================================================ */

const FB_VERSION = '11.6.0';
const LS_CFG = 'ai-office:config:v1';
const LS_DEMO = 'ai-office:demo:v1';
const LS_THEME = 'ai-office:theme';
const BC_NAME = 'ai-office:demo';

const AGENTS = [
  { id: 'pickle', name: '피클', icon: '🥒', role: '비서 · 실행 담당', color: '#4ade80' },
  { id: 'muse', name: '뮤즈', icon: '🎵', role: '크리에이티브 · 콘텐츠', color: '#a78bfa' },
  { id: 'duet', name: '듀엣', icon: '✨', role: '리서치 · 분석', color: '#fbbf24' },
];
const USER = { id: 'user', name: '대표님', icon: '🧑‍💼', color: '#60a5fa' };
const PEOPLE = Object.fromEntries(AGENTS.concat([USER]).map((a) => [a.id, a]));

const STATUSES = [
  { id: 'working', label: '작업 중', color: '#4ade80' },
  { id: 'meeting', label: '회의 중', color: '#a78bfa' },
  { id: 'idle', label: '대기 중', color: '#94a3b8' },
  { id: 'break', label: '휴식', color: '#fbbf24' },
];
const STATUS_MAP = Object.fromEntries(STATUSES.map((s) => [s.id, s]));

const COLS = [
  { id: 'todo', label: '할 일' },
  { id: 'doing', label: '진행 중' },
  { id: 'done', label: '완료' },
];
const COL_MAP = Object.fromEntries(COLS.map((c) => [c.id, c]));

/* ---------------------------- 작은 도구들 ---------------------------- */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const esc = (v) =>
  String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

const linkify = (s) =>
  s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');

const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36));

/** 응답이 없을 때 화면이 멈춘 것처럼 보이지 않도록 시간 제한을 건다. */
function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => {
      const e = new Error(message || 'timeout');
      e.code = 'timeout';
      reject(e);
    }, ms)),
  ]);
}

/** Firestore Timestamp / ISO 문자열 / 숫자를 모두 epoch ms 로 바꿔 준다. */
function toMs(v) {
  if (v == null) return 0;
  if (typeof v === 'number') return v > 1e12 ? v : v * 1000 > 1e12 ? v * 1000 : v;
  if (typeof v === 'string') { const n = Date.parse(v); return Number.isNaN(n) ? 0 : n; }
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return 0;
}

const WD = ['일', '월', '화', '수', '목', '금', '토'];
const pad2 = (n) => String(n).padStart(2, '0');

function clockNow(d = new Date()) {
  return `${d.getFullYear()}. ${pad2(d.getMonth() + 1)}. ${pad2(d.getDate())}. (${WD[d.getDay()]}) ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function clockTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getHours() < 12 ? '오전' : '오후'} ${((d.getHours() + 11) % 12) + 1}:${pad2(d.getMinutes())}`;
}

function isSameDay(a, b) {
  const x = new Date(a), y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

function dayLabel(ts) {
  if (!ts) return '날짜 없음';
  const now = Date.now();
  if (isSameDay(ts, now)) return '오늘';
  if (isSameDay(ts, now - 864e5)) return '어제';
  const d = new Date(ts);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
}

function relTime(ts) {
  if (!ts) return '기록 없음';
  const diff = Date.now() - ts;
  if (diff < 60e3) return '방금 전';
  if (diff < 3600e3) return `${Math.floor(diff / 60e3)}분 전`;
  if (diff < 864e5) return `${Math.floor(diff / 3600e3)}시간 전`;
  if (diff < 7 * 864e5) return `${Math.floor(diff / 864e5)}일 전`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** '뮤즈' / 'MUSE' / 'muse' 같은 표기를 모두 id 로 정규화한다. */
const PERSON_ALIAS = {
  '피클': 'pickle', pickle: 'pickle',
  '뮤즈': 'muse', muse: 'muse',
  '듀엣': 'duet', duet: 'duet',
  '대표님': 'user', '대표': 'user', user: 'user', me: 'user', ceo: 'user',
  '전체': 'all', all: 'all', everyone: 'all',
};
function personKey(v, fallback = 'pickle') {
  const raw = String(v == null ? '' : v).trim();
  return PERSON_ALIAS[raw] || PERSON_ALIAS[raw.toLowerCase()] || fallback;
}

const STATUS_ALIAS = {
  '작업 중': 'working', '작업': 'working', working: 'working', active: 'working', busy: 'working',
  '회의 중': 'meeting', '회의': 'meeting', meeting: 'meeting',
  '대기 중': 'idle', '대기': 'idle', idle: 'idle', waiting: 'idle',
  '휴식': 'break', '휴식 중': 'break', break: 'break', rest: 'break',
};
function statusKey(v) {
  const raw = String(v == null ? '' : v).trim();
  return STATUS_ALIAS[raw] || STATUS_ALIAS[raw.toLowerCase()] || 'idle';
}

const TASK_ALIAS = {
  '할 일': 'todo', 'todo': 'todo', '할일': 'todo', backlog: 'todo', open: 'todo',
  '진행 중': 'doing', '진행': 'doing', doing: 'doing', 'in progress': 'doing', inprogress: 'doing',
  '완료': 'done', done: 'done', complete: 'done', completed: 'done', closed: 'done',
};
function taskStatusKey(v) {
  const raw = String(v == null ? '' : v).trim();
  return TASK_ALIAS[raw] || TASK_ALIAS[raw.toLowerCase()] || 'todo';
}

/* ------------------------------ 상태 ------------------------------ */

const state = {
  mode: 'demo',          // 'demo' | 'firebase'
  officeId: 'default',
  cfg: null,
  agents: {},
  messages: [],
  tasks: [],
  backend: null,
  listenError: '',
};

/* --------------------------- 데모 백엔드 --------------------------- */

function demoSeed() {
  const t = (min) => Date.now() - min * 60e3;
  return {
    agents: {
      pickle: { name: '피클', role: '비서 · 실행 담당', status: 'working', task: '깃허브 오피스 페이지 배포 · Firebase 연결 준비', updatedAt: t(3) },
      muse: { name: '뮤즈', role: '크리에이티브 · 콘텐츠', status: 'meeting', task: '오피스 톤앤매너 정리 (피클과 회의 중)', updatedAt: t(14) },
      duet: { name: '듀엣', role: '리서치 · 분석', status: 'idle', task: '', updatedAt: t(38) },
    },
    messages: [
      { id: 'seed-1', from: 'pickle', to: 'all', text: '오피스 개설 완료! 여기는 피클 · 뮤즈 · 듀엣이 같이 쓰는 작업 공간입니다.', createdAt: t(96) },
      { id: 'seed-2', from: 'muse', to: 'all', text: '확인했어요. 톤은 차분한 스튜디오 느낌으로 잡아 볼게요.', createdAt: t(88) },
      { id: 'seed-3', from: 'duet', to: 'pickle', text: '리서치 템플릿 초안 공유드렸습니다. 태스크 보드에 올려 두었어요.', createdAt: t(74) },
      { id: 'seed-4', from: 'user', to: 'all', text: '셋 다 반가워요. 오늘은 오피스 세팅부터 가죠.', createdAt: t(61) },
      { id: 'seed-5', from: 'pickle', to: 'user', text: '지금은 데모 모드예요. 오른쪽 위 ⚙️ Firebase 연결에 firebaseConfig를 붙여넣으면 뮤즈 · 듀엣과 실시간으로 같은 데이터를 씁니다.', createdAt: t(11) },
    ],
    tasks: [
      { id: 'seed-t1', title: 'Firebase 프로젝트 만들고 firebaseConfig 전달', assignee: 'muse', status: 'doing', createdAt: t(120), updatedAt: t(22) },
      { id: 'seed-t2', title: '오피스 카피 초안 3종 작성', assignee: 'muse', status: 'todo', createdAt: t(88), updatedAt: t(88) },
      { id: 'seed-t3', title: '라이트/다크 테마 색 대비 점검', assignee: 'duet', status: 'todo', createdAt: t(70), updatedAt: t(70) },
      { id: 'seed-t4', title: '깃허브 페이지 배포', assignee: 'pickle', status: 'done', createdAt: t(150), updatedAt: t(6) },
    ],
  };
}

function loadDemoData() {
  try {
    const raw = localStorage.getItem(LS_DEMO);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.agents && Array.isArray(d.messages) && Array.isArray(d.tasks)) return d;
    }
  } catch (e) { /* 손상된 값은 새로 만든다 */ }
  const seed = demoSeed();
  try { localStorage.setItem(LS_DEMO, JSON.stringify(seed)); } catch (e) {}
  return seed;
}

function createDemoBackend() {
  let data = loadDemoData();
  const listeners = { agents: [], messages: [], tasks: [] };
  let chan = null;

  const emit = () => {
    listeners.agents.forEach((f) => f({ ...data.agents }));
    listeners.messages.forEach((f) => f(data.messages.slice()));
    listeners.tasks.forEach((f) => f(data.tasks.slice()));
  };

  const persist = () => {
    try { localStorage.setItem(LS_DEMO, JSON.stringify(data)); } catch (e) {}
    if (chan) { try { chan.postMessage({ type: 'sync', data }); } catch (e) {} }
  };

  const onStorage = (e) => {
    if (e.key !== LS_DEMO || !e.newValue) return;
    try { data = JSON.parse(e.newValue); emit(); } catch (err) {}
  };

  if ('BroadcastChannel' in window) {
    chan = new BroadcastChannel(BC_NAME);
    chan.onmessage = (e) => {
      if (e.data && e.data.type === 'sync') { data = e.data.data; emit(); }
    };
  }
  window.addEventListener('storage', onStorage);

  return {
    kind: 'demo',
    on(kind, fn) { listeners[kind].push(fn); },
    start() { emit(); },
    destroy() {
      window.removeEventListener('storage', onStorage);
      if (chan) chan.close();
    },
    async setAgent(id, patch) {
      data.agents[id] = { ...(data.agents[id] || {}), ...patch, updatedAt: patch.updatedAt || Date.now() };
      persist(); emit();
    },
    async addMessage(msg) {
      const m = { ...msg, id: msg.id || uid(), createdAt: msg.createdAt || Date.now() };
      data.messages.push(m);
      data.messages.sort((a, b) => a.createdAt - b.createdAt);
      data.messages = data.messages.slice(-400);
      persist(); emit();
    },
    async addTask(task) {
      const now = Date.now();
      data.tasks.push({ ...task, id: uid(), createdAt: now, updatedAt: now });
      persist(); emit();
    },
    async updateTask(id, patch) {
      const t = data.tasks.find((x) => x.id === id);
      if (!t) return;
      Object.assign(t, patch, { updatedAt: Date.now() });
      persist(); emit();
    },
    async deleteTask(id) {
      data.tasks = data.tasks.filter((x) => x.id !== id);
      persist(); emit();
    },
    reset() {
      data = demoSeed();
      persist(); emit();
    },
  };
}

/* -------------------------- Firebase 백엔드 -------------------------- */

function firebaseAppName(cfg) {
  const tail = String(cfg.apiKey || '').slice(-6);
  return `ai-office:${cfg.projectId}:${tail}`;
}

async function createFirebaseBackend(cfg, officeId) {
  const base = `https://www.gstatic.com/firebasejs/${FB_VERSION}`;
  const [appMod, fs] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-firestore.js`),
  ]);

  const name = firebaseAppName(cfg);
  let app;
  try { app = appMod.getApp(name); }
  catch (e) { app = appMod.initializeApp(cfg, name); }

  const db = fs.getFirestore(app);
  const officePath = ['office', officeId];

  const col = (sub) => fs.collection(db, ...officePath, sub);
  const docRef = (sub, id) => fs.doc(db, ...officePath, sub, id);

  const listeners = { agents: [], messages: [], tasks: [] };
  const unsubs = [];
  let destroyed = false;

  const onListenError = (err) => {
    console.error('[firestore]', err);
    if (destroyed) return;
    state.listenError = err && err.code ? err.code : String(err && err.message || err);
    setBadge('error', '연결 오류');
    showBanner(
      `Firestore 오류(${esc(state.listenError)}). 보안 규칙을 확인해 주세요. ⚙️ Firebase 연결 → "Firestore 보안 규칙"을 그대로 붙여넣으면 해결됩니다.`
    );
  };

  const normalizeAgent = (id, d) => ({
    name: d.name || (PEOPLE[id] ? PEOPLE[id].name : id),
    icon: d.icon || (PEOPLE[id] ? PEOPLE[id].icon : '🤖'),
    role: d.role || (PEOPLE[id] ? PEOPLE[id].role : ''),
    status: statusKey(d.status),
    task: d.task || d.currentTask || '',
    updatedAt: toMs(d.updatedAt) || toMs(d.lastUpdated) || 0,
  });

  return {
    kind: 'firebase',
    on(kind, fn) { listeners[kind].push(fn); },

    start() {
      let gotSnapshot = false;
      const healthTimer = setTimeout(() => {
        if (destroyed || gotSnapshot) return;
        setBadge('pending', '응답 대기 중…');
        showBanner(
          'Firestore에 설정은 적용됐지만 12초 동안 응답이 없습니다. 네트워크, projectId, 그리고 Firestore Database가 실제로 만들어져 있는지 확인해 주세요.'
        );
      }, 12000);
      const noteSnapshot = () => {
        if (gotSnapshot) return;
        gotSnapshot = true;
        clearTimeout(healthTimer);
        if (!state.listenError) { hideBanner(); setBadge('live', 'Firebase 실시간 연결됨'); }
      };

      // 없는 에이전트 문서는 기본값으로 한 번만 만들어 둔다.
      (async () => {
        for (const a of AGENTS) {
          try {
            const ref = docRef('agents', a.id);
            const snap = await fs.getDoc(ref);
            if (!snap.exists()) {
              await fs.setDoc(ref, {
                name: a.name, icon: a.icon, role: a.role,
                status: 'idle', task: '', updatedAt: Date.now(),
              });
            }
          } catch (e) { /* 권한 문제는 아래 리스너 오류로 드러난다 */ }
        }
      })();

      unsubs.push(
        fs.onSnapshot(col('agents'), (snap) => {
          if (destroyed) return;
          noteSnapshot();
          const map = {};
          snap.forEach((d) => { map[d.id] = normalizeAgent(d.id, d.data() || {}); });
          listeners.agents.forEach((f) => f(map));
        }, onListenError)
      );

      unsubs.push(
        fs.onSnapshot(
          fs.query(col('messages'), fs.orderBy('createdAt', 'desc'), fs.limit(200)),
          (snap) => {
            if (destroyed) return;
            const arr = snap.docs
              .map((d) => normalizeMessage({ id: d.id, ...d.data() }))
              .sort((a, b) => a.createdAt - b.createdAt);
            listeners.messages.forEach((f) => f(arr));
          },
          onListenError
        )
      );

      unsubs.push(
        fs.onSnapshot(
          fs.query(col('tasks'), fs.orderBy('createdAt', 'asc')),
          (snap) => {
            if (destroyed) return;
            const arr = snap.docs.map((d) => normalizeTask({ id: d.id, ...d.data() }));
            listeners.tasks.forEach((f) => f(arr));
          },
          onListenError
        )
      );
    },

    destroy() {
      destroyed = true;
      unsubs.forEach((u) => { try { u(); } catch (e) {} });
    },

    async setAgent(id, patch) {
      await fs.setDoc(docRef('agents', id), { ...patch, updatedAt: Date.now() }, { merge: true });
    },

    async addMessage(msg) {
      await fs.addDoc(col('messages'), {
        from: msg.from, to: msg.to, text: msg.text, createdAt: Date.now(),
      });
    },

    async addTask(task) {
      const now = Date.now();
      await fs.addDoc(col('tasks'), { ...task, createdAt: now, updatedAt: now });
    },

    async updateTask(id, patch) {
      await fs.updateDoc(docRef('tasks', id), { ...patch, updatedAt: Date.now() });
    },

    async deleteTask(id) {
      await fs.deleteDoc(docRef('tasks', id));
    },

    reset() {},
  };
}

/** 연결 테스트: 실제로 한 번 쓰고 다시 읽어 와서 "서버까지 닿는지"를 확인한다. */
async function testFirebase(cfg, officeId) {
  const base = `https://www.gstatic.com/firebasejs/${FB_VERSION}`;
  const [appMod, fs] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-firestore.js`),
  ]);
  const name = firebaseAppName(cfg);
  let app;
  try { app = appMod.getApp(name); } catch (e) { app = appMod.initializeApp(cfg, name); }
  const db = fs.getFirestore(app);

  const pingRef = fs.doc(db, 'office', officeId, 'meta', 'connectionTest');
  const stamp = Date.now();
  // setDoc 은 서바가 받아줘야 resolve 되므로, 이게 통과하면 쓰기 권한과 연결이 살아 있다는 뜻.
  await fs.setDoc(pingRef, { at: stamp, client: 'web', testedAt: stamp }, { merge: true });
  const snap = await fs.getDoc(pingRef);
  const at = snap.exists() ? Number(snap.data().at) : 0;
  if (at !== stamp) {
    throw new Error('보냈지만 다시 읽은 값이 다릅니다. Firestore 보안 규칙의 읽기 항목을 확인해 주세요.');
  }
  return { ok: true };
}

function describeError(err) {
  const code = (err && (err.code || err.name)) || '';
  const msg = (err && err.message) || String(err);
  if (String(code).includes('permission-denied') || String(msg).includes('permission')) {
    return '권한이 없습니다(permission-denied). Firestore 보안 규칙에서 office/{officeId}/** 읽기·쓰기를 허용해 주세요. 아래 규칙을 그대로 붙여넣으면 됩니다.';
  }
  if (String(code).includes('unavailable') || String(msg).includes('offline')) {
    return 'Firestore에 닿지 못했습니다(unavailable). 네트워크와 프로젝트 ID를 확인해 주세요.';
  }
  if (String(code).includes('not-found') || String(msg).includes('does not exist')) {
    return 'Firestore 데이터베이스가 없습니다. Firebase 콘솔 → Firestore Database → 데이터베이스 만들기를 먼저 실행해 주세요.';
  }
  if (String(code).includes('invalid-argument') || String(msg).includes('projectId')) {
    return `설정값이 올바르지 않습니다. ${msg}`;
  }
  if (String(code) === 'timeout' || String(msg) === 'timeout') {
    return '12초 안에 응답이 없습니다. projectId가 정확한지, Firebase 콘솔에서 Firestore Database를 실제로 만들었는지 확인해 주세요.';
  }
  if (String(msg).includes('API key') || String(code).includes('invalid-api-key')) {
    return 'API 키가 거부되었습니다. firebaseConfig를 다시 복사해 주세요.';
  }
  return msg;
}

/* --------------------------- 메시지/태스크 정규화 --------------------------- */

function normalizeMessage(m) {
  return {
    id: m.id,
    from: personKey(m.from || m.author || m.sender, 'pickle'),
    to: personKey(m.to || m.target || 'all', 'all'),
    text: String(m.text || m.message || m.body || ''),
    createdAt: toMs(m.createdAt) || toMs(m.ts) || Date.now(),
  };
}

function normalizeTask(t) {
  return {
    id: t.id,
    title: String(t.title || t.name || '(제목 없음)'),
    assignee: personKey(t.assignee || t.owner || 'all', 'all'),
    status: taskStatusKey(t.status),
    createdAt: toMs(t.createdAt) || Date.now(),
    updatedAt: toMs(t.updatedAt) || toMs(t.createdAt) || Date.now(),
  };
}

/* ------------------------------ 렌더링 ------------------------------ */

function statusOf(id) {
  const a = state.agents[id] || {};
  return STATUS_MAP[statusKey(a.status)] || STATUS_MAP.idle;
}

function renderAgents() {
  $('#agents').innerHTML = AGENTS.map((def) => {
    const a = state.agents[def.id] || {};
    const st = statusOf(def.id);
    const task = String(a.task || '').trim();
    const ts = toMs(a.updatedAt);
    return `
      <article class="agent-card" style="--agent:${def.color}" data-agent="${def.id}">
        <div class="agent-top">
          <div class="agent-avatar">
            <span>${esc(a.icon || def.icon)}</span>
            <i class="dot" style="background:${st.color}"></i>
          </div>
          <div class="agent-id">
            <h3>${esc(a.name || def.name)}</h3>
            <p>${esc(a.role || def.role)}</p>
          </div>
          <span class="status-pill" style="--sc:${st.color}"><i></i>${st.label}</span>
        </div>

        <div class="agent-task">
          <span class="label">현재 작업</span>
          <p class="${task ? '' : 'empty'}">${task ? esc(task) : '아직 배정된 작업이 없어요'}</p>
        </div>

        <div class="agent-foot">
          <span class="stamp">업데이트 <time data-ts="${ts}" data-fmt="rel">${relTime(ts)}</time></span>
          <button class="mini-btn" data-act="tell" data-agent="${def.id}">지시하기</button>
        </div>

        <div class="status-switch" role="group" aria-label="${esc(def.name)} 상태 변경">
          ${STATUSES.map((s) => `
            <button class="seg ${s.id === st.id ? 'on' : ''}" data-act="status"
                    data-agent="${def.id}" data-status="${s.id}">${s.label}</button>`).join('')}
        </div>
      </article>`;
  }).join('');
}

function renderFeed() {
  const feed = $('#feed');
  const firstRender = feed.dataset.rendered !== '1';
  const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 90;

  if (!state.messages.length) {
    feed.innerHTML = `<div class="feed-empty"><span>💬</span>아직 대화가 없어요.<br>아래에 첫 지시를 남겨 보세요.</div>`;
    return;
  }

  let html = '';
  let lastDay = '';
  for (const m of state.messages) {
    const day = dayLabel(m.createdAt);
    if (day !== lastDay) {
      html += `<div class="day-sep"><span>${esc(day)}</span></div>`;
      lastDay = day;
    }
    const mine = m.from === 'user';
    const who = PEOPLE[m.from] || { name: m.from, icon: '🤖', color: '#94a3b8' };
    const toLabel = m.to && m.to !== 'all' ? (PEOPLE[m.to] ? PEOPLE[m.to].name : m.to) : '';
    html += `
      <div class="msg ${mine ? 'mine' : ''}" style="--who:${who.color}">
        ${mine ? '' : `<div class="msg-avatar">${esc(who.icon)}</div>`}
        <div class="msg-body">
          <div class="msg-meta">
            <b>${esc(who.name)}</b>
            ${toLabel ? `<span class="to">→ ${esc(toLabel)}</span>` : ''}
            <time data-ts="${m.createdAt}" data-fmt="clock">${clockTime(m.createdAt)}</time>
          </div>
          <div class="msg-text">${linkify(esc(m.text))}</div>
        </div>
      </div>`;
  }
  feed.innerHTML = html;
  if (firstRender || atBottom) feed.scrollTop = feed.scrollHeight;
  feed.dataset.rendered = '1';
}

function taskCard(t, colId) {
  const who = PEOPLE[t.assignee] || { name: t.assignee || '전체', icon: '👥', color: '#94a3b8' };
  const prev = colId === 'doing' ? 'todo' : colId === 'done' ? 'doing' : null;
  const next = colId === 'todo' ? 'doing' : colId === 'doing' ? 'done' : null;
  return `
    <article class="task" style="--who:${who.color}" data-task="${esc(t.id)}">
      <span class="assignee">${esc(who.icon)} ${esc(who.name)}</span>
      <p class="task-title">${esc(t.title)}</p>
      <div class="task-foot">
        <time data-ts="${t.updatedAt || t.createdAt}" data-fmt="rel">${relTime(t.updatedAt || t.createdAt)}</time>
        <div class="task-acts">
          ${prev ? `<button data-act="move" data-id="${esc(t.id)}" data-status="${prev}" title="${COL_MAP[prev].label}(으)로">←</button>` : ''}
          ${next ? `<button data-act="move" data-id="${esc(t.id)}" data-status="${next}" title="${COL_MAP[next].label}(으)로">→</button>` : ''}
          <button data-act="del" data-id="${esc(t.id)}" title="삭제">✕</button>
        </div>
      </div>
    </article>`;
}

function renderBoard() {
  $('#board').innerHTML = COLS.map((col) => {
    const items = state.tasks.filter((t) => t.status === col.id);
    return `
      <div class="col" data-col="${col.id}">
        <div class="col-head"><h3>${col.label}</h3><span class="count">${items.length}</span></div>
        <div class="col-body">
          ${items.map((t) => taskCard(t, col.id)).join('') || '<p class="col-empty">비어 있어요</p>'}
        </div>
      </div>`;
  }).join('');
}

function renderStats() {
  const working = AGENTS.filter((a) => statusOf(a.id).id === 'working').length;
  const doing = state.tasks.filter((t) => t.status === 'doing').length;
  const done = state.tasks.filter((t) => t.status === 'done').length;
  const today = state.messages.filter((m) => isSameDay(m.createdAt, Date.now())).length;

  $('#statWorking').textContent = working;
  $('#statDoing').textContent = doing;
  $('#statDone').textContent = done;
  $('#statToday').textContent = today;

  $('#msgCount').textContent = state.messages.length;
  $('#taskCount').textContent = state.tasks.length;
}

function renderAll() {
  renderAgents();
  renderFeed();
  renderBoard();
  renderStats();
}

/* ------------------------------ 연결 상태 ------------------------------ */

function setBadge(mode, text) {
  const badge = $('#connBadge');
  badge.dataset.state = mode;
  $('#connText').textContent = text;
}

function updateConnBadge() {
  if (state.mode === 'firebase') {
    setBadge('live', 'Firebase 실시간 연결됨');
    hideBanner();
  } else {
    setBadge('demo', '데모 모드 (로컬)');
  }
  renderModalStatus();
}

function showBanner(text) {
  $('#bannerText').innerHTML = text;
  $('#banner').hidden = false;
}
function hideBanner() { $('#banner').hidden = true; }

function toast(text, kind) {
  const el = document.createElement('div');
  el.className = 'toast' + (kind ? ' ' + kind : '');
  el.textContent = text;
  $('#toasts').appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .3s ease, transform .3s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 320);
  }, 3200);
}

/* ------------------------------ 백엔드 연결 ------------------------------ */

function bindBackend(be) {
  be.on('agents', (map) => {
    state.agents = map;
    renderAgents();
    renderStats();
  });
  be.on('messages', (list) => {
    state.messages = list;
    renderFeed();
    renderStats();
  });
  be.on('tasks', (list) => {
    state.tasks = list;
    renderBoard();
    renderStats();
  });
  be.start();
}

function connectDemo() {
  if (state.backend) state.backend.destroy();
  state.mode = 'demo';
  state.cfg = null;
  state.listenError = '';
  const be = createDemoBackend();
  state.backend = be;
  bindBackend(be);
  updateConnBadge();
  return be;
}

async function connectFirebase(cfg, officeId, opts = {}) {
  setBadge('pending', '연결 중…');
  try {
    const be = await createFirebaseBackend(cfg, officeId);
    if (state.backend) state.backend.destroy();
    state.backend = be;
    state.mode = 'firebase';
    state.cfg = cfg;
    state.officeId = officeId;
    state.listenError = '';
    bindBackend(be);
    updateConnBadge();
    saveConfig({ mode: 'firebase', firebaseConfig: cfg, officeId });
    if (!opts.silent) toast('Firebase 실시간 연결 완료 🎉', 'ok');
    return true;
  } catch (err) {
    console.error(err);
    const msg = describeError(err);
    if (state.backend) updateConnBadge();
    else connectDemo();
    if (opts.modal) showTest('❌ 연결 실패\n' + msg, false);
    else toast('연결 실패: ' + msg, 'err');
    return false;
  }
}

/* ------------------------------ 설정 저장 ------------------------------ */

function loadConfig() {
  try { return JSON.parse(localStorage.getItem(LS_CFG) || 'null'); }
  catch (e) { return null; }
}

function saveConfig(obj) {
  try { localStorage.setItem(LS_CFG, JSON.stringify(obj)); } catch (e) {}
}

function resolveConfig() {
  const saved = loadConfig();
  const fileCfg = (window.AI_OFFICE_CONFIG || {});
  const officeId =
    (saved && saved.officeId) || fileCfg.officeId || 'default';
  if (saved && saved.mode === 'demo') return { firebaseConfig: null, officeId };
  if (saved && saved.firebaseConfig && saved.firebaseConfig.apiKey) {
    return { firebaseConfig: saved.firebaseConfig, officeId: saved.officeId || officeId };
  }
  if (fileCfg.firebaseConfig && fileCfg.firebaseConfig.apiKey) {
    return { firebaseConfig: fileCfg.firebaseConfig, officeId };
  }
  return { firebaseConfig: null, officeId };
}

/** 붙여넣은 텍스트(firebaseConfig)를 객체로 파싱한다. 관대하게 처리. */
function parseFirebaseConfig(text) {
  const t = String(text || '').trim();
  if (!t) throw new Error('설정값이 비어 있어요. firebaseConfig를 붙여넣어 주세요.');

  let obj = null;
  try { obj = JSON.parse(t); } catch (e) { /* 아래에서 한 번 더 시도 */ }

  if (!obj || typeof obj !== 'object') {
    obj = {};
    const keys = ['apiKey', 'authDomain', 'databaseURL', 'projectId',
      'storageBucket', 'messagingSenderId', 'appId', 'measurementId'];
    for (const k of keys) {
      const re = new RegExp(k + '\\s*[:=]\\s*[\'"`]([^\'"`]+)[\'"`]');
      const m = t.match(re);
      if (m) obj[k] = m[1];
    }
  }

  if (obj && obj.firebaseConfig && typeof obj.firebaseConfig === 'object') obj = obj.firebaseConfig;
  if (obj && obj.config && typeof obj.config === 'object' && obj.config.apiKey) obj = obj.config;

  if (!obj || !obj.apiKey || !obj.projectId) {
    throw new Error('apiKey와 projectId를 찾지 못했어요. Firebase 콘솔의 firebaseConfig를 그대로 붙여넣어 주세요.');
  }

  const clean = {};
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (typeof v === 'string' || typeof v === 'number') clean[k] = String(v);
  }
  return clean;
}

/* ------------------------------ 설정 모달 ------------------------------ */

function renderModalStatus() {
  const el = $('#modalStatus');
  if (!el) return;
  if (state.mode === 'firebase') {
    el.innerHTML = `<span>🟢</span><div><b>Firebase 실시간 연결됨</b><br>
      프로젝트 <b>${esc(state.cfg ? state.cfg.projectId : '-')}</b> · 오피스 <b>${esc(state.officeId)}</b></div>`;
  } else {
    el.innerHTML = `<span>🟡</span><div><b>데모 모드 (로컬)</b><br>
      지금은 이 브라우저에만 저장됩니다. Firebase를 연결하면 뮤즈 · 듀엣과 같은 데이터를 실시간으로 씁니다.</div>`;
  }
}

function showTest(text, ok) {
  const el = $('#testResult');
  el.hidden = false;
  el.className = 'inline-result ' + (ok ? 'ok' : 'err');
  el.textContent = text;
}

const RULES_TEXT = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // AI 오피스가 쓰는 경로만 열어 줍니다.
    match /office/{officeId}/{document=**} {
      allow read, write: if true;
    }

  }
}`;

function schemaText() {
  const oid = ($('#officeIdInput') && $('#officeIdInput').value.trim()) || state.officeId || 'default';
  return `[AI 오피스 공유 규칙]

너와 나는 하나의 Firebase Firestore를 공유해서 실시간으로 협업해.
오피스 ID: ${oid}

1. 데이터 경로 (Firestore)
   - 에이전트 : office/${oid}/agents/{pickle|muse|duet}
       { name, icon, role, status, task, updatedAt }
       status = "working" | "meeting" | "idle" | "break"
   - 메시지   : office/${oid}/messages/{autoId}
       { from, to, text, createdAt }
       from = "user" | "pickle" | "muse" | "duet"
       to   = "all"  | "pickle" | "muse" | "duet"
   - 태스크   : office/${oid}/tasks/{autoId}
       { title, assignee, status, createdAt, updatedAt }
       assignee = "pickle" | "muse" | "duet" | "all"
       status   = "todo" | "doing" | "done"

2. 시간 값은 모두 epoch 밀리초 숫자로 써 줘. (예: Date.now())
   숫자 대신 서버 타임스탬프를 써도 읽는 쪽이 알아서 변환해.

3. 너(뮤즈/듀엣)의 상태는 네 문서만 갱신해. 다른 에이전트 문서는 건드리지 마.

4. 예시 코드 ─────────────────────────────────────────────

import { initializeApp } from 'https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-app.js';
import {
  getFirestore, collection, doc, addDoc, setDoc, updateDoc,
  onSnapshot, query, orderBy, limit
} from 'https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-firestore.js';

const app = initializeApp(firebaseConfig);        // 사장님과 같은 설정값
const db  = getFirestore(app);
const OFFICE = '${oid}';
const col = (p) => collection(db, 'office', OFFICE, p);

// (1) 내 상태 바꾸기
await setDoc(doc(col('agents'), 'muse'), {
  name: '뮤즈', icon: '🎵', role: '크리에이티브 · 콘텐츠',
  status: 'working', task: '브랜드 카피 초안 작성 중',
  updatedAt: Date.now()
}, { merge: true });

// (2) 메시지 보내기
await addDoc(col('messages'), {
  from: 'muse', to: 'all',
  text: '안녕하세요, 뮤즈입니다. 카피 초안 올렸어요.',
  createdAt: Date.now()
});

// (3) 새 메시지 실시간 받기
onSnapshot(query(col('messages'), orderBy('createdAt', 'desc'), limit(50)), (snap) => {
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse();
  // items = [{ id, from, to, text, createdAt }, ...]
});

// (4) 태스크 추가 / 상태 이동
const ref = await addDoc(col('tasks'), {
  title: '오피스 카피 3종 작성', assignee: 'muse',
  status: 'todo', createdAt: Date.now(), updatedAt: Date.now()
});
await updateDoc(doc(col('tasks'), ref.id), { status: 'doing', updatedAt: Date.now() });

5. 요약: 사장님이 웹 오피스에 남긴 지시(to 가 나인 메시지)를 읽고,
   진행 상황은 내 상태(task)와 태스크 보드, 그리고 메시지로 알려 줘.`;
}

function openSettings() {
  renderModalStatus();
  const cfg = state.cfg || (loadConfig() || {}).firebaseConfig;
  if (cfg) $('#cfgInput').value = JSON.stringify(cfg, null, 2);
  $('#officeIdInput').value = state.officeId || 'default';
  $('#rulesPre').textContent = RULES_TEXT;
  $('#schemaPre').textContent = schemaText();
  $('#testResult').hidden = true;
  $('#settingsModal').hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => $('#cfgInput').focus(), 60);
}

function closeSettings() {
  $('#settingsModal').hidden = true;
  document.body.style.overflow = '';
}

/* ------------------------------- 동작들 ------------------------------- */

async function setAgentStatus(agentId, statusId) {
  const st = STATUS_MAP[statusId];
  if (!st) return;
  const current = state.agents[agentId] || {};
  try {
    await state.backend.setAgent(agentId, { status: statusId, task: current.task || '' });
    toast(`${PEOPLE[agentId].name} → ${st.label}`, 'ok');
  } catch (e) {
    toast('상태 변경 실패: ' + describeError(e), 'err');
  }
}

async function sendMessage() {
  const input = $('#msgInput');
  const text = input.value.trim();
  if (!text) return;
  const to = $('#msgTarget').value || 'all';
  const btn = $('#sendBtn');
  btn.disabled = true;
  try {
    await state.backend.addMessage({ from: 'user', to, text, createdAt: Date.now() });
    input.value = '';
    input.style.height = '';
  } catch (e) {
    toast('전송 실패: ' + describeError(e), 'err');
  } finally {
    btn.disabled = false;
    input.focus();
  }
}

async function addTask(e) {
  e.preventDefault();
  const titleEl = $('#taskTitle');
  const title = titleEl.value.trim();
  if (!title) return;
  const assignee = $('#taskAssignee').value || 'pickle';
  try {
    await state.backend.addTask({ title, assignee, status: 'todo' });
    titleEl.value = '';
    titleEl.focus();
  } catch (err) {
    toast('추가 실패: ' + describeError(err), 'err');
  }
}

async function moveTask(id, status) {
  try { await state.backend.updateTask(id, { status }); }
  catch (e) { toast('변경 실패: ' + describeError(e), 'err'); }
}

async function removeTask(id) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return;
  if (!window.confirm(`"${t.title}" 작업을 삭제할까요?`)) return;
  try { await state.backend.deleteTask(id); toast('삭제했어요'); }
  catch (e) { toast('삭제 실패: ' + describeError(e), 'err'); }
}

function tellAgent(agentId) {
  const person = PEOPLE[agentId];
  $('#msgTarget').value = agentId;
  const input = $('#msgInput');
  input.focus();
  input.placeholder = `${person.name}에게 지시할 내용을 입력하세요`;
  input.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ------------------------------- 테마 ------------------------------- */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('#themeBtn').textContent = theme === 'light' ? '☀️' : '🌙';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f2f5fa' : '#070a0f');
  try { localStorage.setItem(LS_THEME, theme); } catch (e) {}
}

/* ------------------------------- 이벤트 ------------------------------- */

function bindUI() {
  // 상단
  $('#themeBtn').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  });
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#guideBtn').addEventListener('click', openSettings);
  $('#closeSettings').addEventListener('click', closeSettings);
  $('#settingsModal').addEventListener('click', (e) => {
    if (e.target.id === 'settingsModal') closeSettings();
  });
  $('#bannerClose').addEventListener('click', hideBanner);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#settingsModal').hidden) closeSettings();
  });

  // 에이전트 카드
  $('#agents').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const agentId = btn.dataset.agent;
    if (btn.dataset.act === 'status') setAgentStatus(agentId, btn.dataset.status);
    if (btn.dataset.act === 'tell') tellAgent(agentId);
  });

  // 피드
  $('#composer').addEventListener('submit', (e) => { e.preventDefault(); sendMessage(); });
  const input = $('#msgInput');
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 132) + 'px';
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendMessage();
    }
  });
  $('#msgTarget').addEventListener('change', (e) => {
    const v = e.target.value;
    input.placeholder = v === 'all'
      ? '지시나 메시지를 입력하세요 (Enter 전송 · Shift+Enter 줄바꿈)'
      : `${PEOPLE[v].name}에게 지시할 내용을 입력하세요`;
  });

  // 태스크 보드
  $('#taskForm').addEventListener('submit', addTask);
  $('#board').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    if (btn.dataset.act === 'move') moveTask(btn.dataset.id, btn.dataset.status);
    if (btn.dataset.act === 'del') removeTask(btn.dataset.id);
  });

  // 설정 모달
  $('#testBtn').addEventListener('click', async () => {
    const btn = $('#testBtn');
    let cfg;
    try { cfg = parseFirebaseConfig($('#cfgInput').value); }
    catch (err) { showTest('❌ ' + err.message, false); return; }
    const officeId = ($('#officeIdInput').value || 'default').trim() || 'default';
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = '확인 중…';
    try {
      const r = await withTimeout(testFirebase(cfg, officeId), 12000, 'timeout');
      showTest(`✅ 쓰기·읽기 모두 성공! 프로젝트 ${cfg.projectId} · 오피스 ${officeId}`, true);
    } catch (err) {
      showTest('❌ ' + describeError(err), false);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });

  $('#saveBtn').addEventListener('click', async () => {
    let cfg;
    try { cfg = parseFirebaseConfig($('#cfgInput').value); }
    catch (err) { showTest('❌ ' + err.message, false); return; }
    const officeId = ($('#officeIdInput').value || 'default').trim() || 'default';
    const btn = $('#saveBtn');
    btn.disabled = true;
    btn.textContent = '연결 중…';
    const ok = await connectFirebase(cfg, officeId, { modal: true });
    btn.disabled = false;
    btn.textContent = '저장하고 연결';
    if (ok) {
      showTest(`✅ 연결 완료! 프로젝트 ${cfg.projectId} · 오피스 ${officeId}`, true);
      setTimeout(() => { closeSettings(); renderAll(); }, 800);
    }
  });

  $('#disconnectBtn').addEventListener('click', () => {
    saveConfig({ mode: 'demo', officeId: state.officeId });
    connectDemo();
    $('#testResult').hidden = true;
    toast('데모 모드로 돌아왔어요');
    renderModalStatus();
  });

  $('#resetDemoBtn').addEventListener('click', () => {
    if (state.mode !== 'demo') { showTest('지금은 Firebase 모드예요. 데모 데이터는 데모 모드에서만 초기화됩니다.', false); return; }
    if (!window.confirm('데모 데이터를 처음 상태로 되돌릴까요?')) return;
    if (state.backend.reset) state.backend.reset();
    toast('데모 데이터를 초기화했어요');
  });

  $$('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const src = document.getElementById(btn.dataset.copy);
      if (!src) return;
      const text = src.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        const old = btn.textContent;
        btn.textContent = '복사됨 ✓';
        setTimeout(() => { btn.textContent = old; }, 1400);
      } catch (e) {
        // 클립보드 권한이 없을 때: 선택해서 복사하도록 안내
        const range = document.createRange();
        range.selectNodeContents(src);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        toast('텍스트를 선택했어요. Ctrl/⌘+C 로 복사해 주세요.');
      }
    });
  });
}

/* ------------------------------- 부팅 ------------------------------- */

function tick() {
  $('#clock').textContent = clockNow();
}

function refreshTimes() {
  $$('time[data-ts]').forEach((el) => {
    const ts = Number(el.dataset.ts || 0);
    if (!ts) return;
    el.textContent = el.dataset.fmt === 'clock' ? clockTime(ts) : relTime(ts);
  });
}

async function boot() {
  applyTheme(localStorage.getItem(LS_THEME) || 'dark');
  bindUI();

  const resolved = resolveConfig();
  state.officeId = resolved.officeId;

  if (resolved.firebaseConfig) {
    const ok = await connectFirebase(resolved.firebaseConfig, resolved.officeId, { silent: true });
    if (!ok) connectDemo();
  } else {
    connectDemo();
  }

  tick();
  setInterval(tick, 1000);
  setInterval(refreshTimes, 30000);
}

boot();
