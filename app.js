/* ============================================================
   AI OFFICE — app.js
   피클 · 뮤즈 · 듀엣 · 닷츠가 함께 쓰는 공동 사무실
   GitHub Pages(정적 호스팅) + Firebase Firestore/Auth(실시간 동기화 + 로그인 잠금)
   ============================================================ */

const FB_VERSION = '11.6.0';
const LS_CFG = 'ai-office:config:v1';
const LS_DEMO = 'ai-office:demo:v1';
const LS_THEME = 'ai-office:theme';
const LS_PIN = 'ai-office:pin';
const SS_UNLOCK = 'ai-office:unlocked';
const BC_NAME = 'ai-office:demo';

const AGENTS = [
  { id: 'pickle', name: '피클', icon: '🥒', role: '비서 · 실행 담당', color: '#4ade80' },
  { id: 'muse', name: '뮤즈', icon: '🎵', role: '크리에이티브 · 콘텐츠', color: '#a78bfa' },
  { id: 'duet', name: '듀엣', icon: '✨', role: '리서치 · 분석', color: '#fbbf24' },
  { id: 'dots', name: '닷츠', icon: '🟣', role: '전략 · 기획', color: '#c084fc' },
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

/* 일정은 'YYYY-MM-DD' 문자열로 다룬다. (UTC 로 읽으면 하루씩 밀리므로 로컬 날짜로 해석) */

function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s).trim());
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

function dayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 오늘 기준 남은 일수 (오늘 0, 내일 1, 어제 -1). 날짜가 없으면 null. */
function daysFromToday(s) {
  const d = parseDay(s);
  if (!d) return null;
  const now = new Date();
  return Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
}

/** "12월 18일 (목) 16:00" 처럼 읽기 좋은 형태로. */
function eventWhen(ev) {
  const d = parseDay(ev.date);
  if (!d) return String(ev.date || '날짜 없음');
  const y = d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()}. `;
  const base = `${y}${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
  return ev.time ? `${base} ${ev.time}` : base;
}

function normTime(v) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v == null ? '' : v).trim());
  if (!m) return '';
  const h = Math.min(23, Math.max(0, +m[1]));
  return `${pad2(h)}:${m[2]}`;
}

/** '뮤즈' / 'MUSE' / 'muse' 같은 표기를 모두 id 로 정규화한다. */
const PERSON_ALIAS = {
  '피클': 'pickle', pickle: 'pickle',
  '뮤즈': 'muse', muse: 'muse',
  '듀엣': 'duet', duet: 'duet',
  '닷츠': 'dots', dots: 'dots',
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
  '할 일': 'todo', todo: 'todo', '할일': 'todo', backlog: 'todo', open: 'todo',
  '진행 중': 'doing', '진행': 'doing', doing: 'doing', 'in progress': 'doing', inprogress: 'doing',
  '완료': 'done', done: 'done', complete: 'done', completed: 'done', closed: 'done',
};
function taskStatusKey(v) {
  const raw = String(v == null ? '' : v).trim();
  return TASK_ALIAS[raw] || TASK_ALIAS[raw.toLowerCase()] || 'todo';
}

function normalizeEmails(v) {
  const arr = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[\s,;]+/);
  const out = [];
  for (const item of arr) {
    const e = String(item).trim().toLowerCase();
    if (e && e.indexOf('@') > 0 && out.indexOf(e) === -1) out.push(e);
  }
  return out;
}

/* ------------------------------ 상태 ------------------------------ */

const state = {
  mode: 'demo',            // 'demo' | 'firebase'
  officeId: 'default',
  cfg: null,
  allowedEmails: [],
  agents: {},
  messages: [],
  tasks: [],
  events: [],
  eventDay: '',
  backend: null,
  listenError: '',
  // 인증
  authMod: null,
  auth: null,
  user: null,
  authReady: false,
  // 잠금
  pinEnabled: false,
  unlocked: false,
  locked: false,
};

function currentEmail() {
  return state.user && state.user.email ? String(state.user.email).toLowerCase() : '';
}
function needsAuth() {
  return state.mode === 'firebase' && state.allowedEmails.length > 0;
}

/* --------------------------- 데모 백엔드 --------------------------- */

function demoSeed() {
  const t = (min) => Date.now() - min * 60e3;
  return {
    agents: {
      pickle: { name: '피클', role: '비서 · 실행 담당', status: 'working', task: '깃허브 오피스 페이지 배포 · Firebase 연결 준비', updatedAt: t(3) },
      muse: { name: '뮤즈', role: '크리에이티브 · 콘텐츠', status: 'meeting', task: '오피스 톤앤매너 정리 (피클과 회의 중)', updatedAt: t(14) },
      duet: { name: '듀엣', role: '리서치 · 분석', status: 'idle', task: '', updatedAt: t(38) },
      dots: { name: '닷츠', role: '전략 · 기획', status: 'idle', task: '', updatedAt: t(27) },
    },
    messages: [
      { id: 'seed-1', from: 'pickle', to: 'all', text: '오피스 개설 완료! 여기는 피클 · 뮤즈 · 듀엣 · 닷츠가 같이 쓰는 작업 공간입니다.', createdAt: t(96) },
      { id: 'seed-2', from: 'muse', to: 'all', text: '확인했어요. 톤은 차분한 스튜디오 느낌으로 잡아 볼게요.', createdAt: t(88) },
      { id: 'seed-3', from: 'duet', to: 'pickle', text: '리서치 템플릿 초안 공유드렸습니다. 태스크 보드에 올려 두었어요.', createdAt: t(74) },
      { id: 'seed-6', from: 'dots', to: 'all', text: '닷츠입니다. 전략 · 기획 쪽으로 같이 들어와서 잘 부탁드려요.', createdAt: t(66) },
      { id: 'seed-4', from: 'user', to: 'all', text: '넷 다 반가워요. 오늘은 오피스 세팅부터 가죠.', createdAt: t(61) },
      { id: 'seed-5', from: 'pickle', to: 'user', text: '지금은 데모 모드예요. 오른쪽 위 ⚙️ Firebase 연결에 firebaseConfig를 붙여넣으면 뮤즈 · 듀엣 · 닷츠와 실시간으로 같은 데이터를 씁니다.', createdAt: t(11) },
    ],
    tasks: [
      { id: 'seed-t1', title: 'Firebase 프로젝트 만들고 firebaseConfig 전달', assignee: 'muse', status: 'doing', createdAt: t(120), updatedAt: t(22) },
      { id: 'seed-t2', title: '오피스 카피 초안 3종 작성', assignee: 'muse', status: 'todo', createdAt: t(88), updatedAt: t(88) },
      { id: 'seed-t3', title: '라이트/다크 테마 색 대비 점검', assignee: 'duet', status: 'todo', createdAt: t(70), updatedAt: t(70) },
      { id: 'seed-t5', title: '다음 분기 전략 초안 정리', assignee: 'dots', status: 'todo', createdAt: t(60), updatedAt: t(60) },
      { id: 'seed-t4', title: '깃허브 페이지 배포', assignee: 'pickle', status: 'done', createdAt: t(150), updatedAt: t(6) },
    ],
    events: [
      { id: 'seed-e1', title: '주간 오피스 회의', date: dayStr(new Date(Date.now() + 2 * 864e5)), time: '10:30', owner: 'all', note: '피클 · 뮤즈 · 듀엣 · 닷츠 진행 상황 공유', createdAt: t(70), updatedAt: t(70) },
      { id: 'seed-e2', title: '카피 초안 마감', date: dayStr(new Date(Date.now() + 5 * 864e5)), time: '', owner: 'muse', note: '', createdAt: t(52), updatedAt: t(52) },
    ],
  };
}

function loadDemoData() {
  try {
    const raw = localStorage.getItem(LS_DEMO);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.agents && Array.isArray(d.messages) && Array.isArray(d.tasks)) {
        let migrated = false;
        // 일정 기능이 생기기 전에 저장된 데모 데이터에도 예시 일정을 한 번 넣어 준다.
        if (!Array.isArray(d.events) || !d.events.length) {
          d.events = demoSeed().events;
          migrated = true;
        }
        // 닷츠 합류 전에 저장된 데모 데이터에도 닷츠 자리를 한 번 만들어 준다.
        if (!d.agents.dots) {
          d.agents.dots = { ...demoSeed().agents.dots, updatedAt: Date.now() };
          migrated = true;
        }
        if (migrated) {
          try { localStorage.setItem(LS_DEMO, JSON.stringify(d)); } catch (err) {}
        }
        return d;
      }
    }
  } catch (e) { /* 손상된 값은 새로 만든다 */ }
  const seed = demoSeed();
  try { localStorage.setItem(LS_DEMO, JSON.stringify(seed)); } catch (e) {}
  return seed;
}

function createDemoBackend() {
  let data = loadDemoData();
  const listeners = { agents: [], messages: [], tasks: [], events: [] };
  let chan = null;
  let started = false;

  const emit = () => {
    if (!started) return;
    listeners.agents.forEach((f) => f({ ...data.agents }));
    listeners.messages.forEach((f) => f(data.messages.slice()));
    listeners.tasks.forEach((f) => f(data.tasks.slice()));
    listeners.events.forEach((f) => f(sortEvents(data.events || [])));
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
    get started() { return started; },
    on(kind, fn) { listeners[kind].push(fn); },
    start() { started = true; emit(); },
    stop() { started = false; },
    destroy() {
      started = false;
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
    async addEvent(ev) {
      const now = Date.now();
      data.events.push({ ...ev, id: uid(), createdAt: now, updatedAt: now });
      persist(); emit();
    },
    async deleteEvent(id) {
      data.events = data.events.filter((x) => x.id !== id);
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
  // NOTE: Firebase handler.js parses appName with split(":") — colons break popup resolution.
  return `ai-office_${cfg.projectId || 'p'}_${tail}`;
}

async function loadFirebase(cfg) {
  const base = `https://www.gstatic.com/firebasejs/${FB_VERSION}`;
  const [appMod, fs, authMod] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-firestore.js`),
    import(`${base}/firebase-auth.js`),
  ]);
  const name = firebaseAppName(cfg);
  let app;
  try { app = appMod.getApp(name); }
  catch (e) { app = appMod.initializeApp(cfg, name); }
  return { app, fs, authMod, db: fs.getFirestore(app), auth: authMod.getAuth(app) };
}

async function createFirebaseBackend(cfg, officeId) {
  const { fs, authMod, db, auth } = await loadFirebase(cfg);

  const officePath = ['office', officeId];
  const col = (sub) => fs.collection(db, ...officePath, sub);
  const docRef = (sub, id) => fs.doc(db, ...officePath, sub, id);

  const listeners = { agents: [], messages: [], tasks: [], events: [] };
  let unsubs = [];
  let destroyed = false;
  let started = false;

  const onListenError = (err) => {
    console.error('[firestore]', err);
    if (destroyed) return;
    state.listenError = err && err.code ? err.code : String((err && err.message) || err);
    setBadge('error', '연결 오류');
    showBanner(
      `Firestore 오류(<b>${esc(state.listenError)}</b>). 보안 규칙을 확인해 주세요. ⚙️ 설정 → "Firestore 보안 규칙"을 그대로 붙여넣으면 해결됩니다.`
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

  const backend = {
    kind: 'firebase',
    authMod,
    auth,
    get started() { return started; },
    on(kind, fn) { listeners[kind].push(fn); },

    start() {
      if (destroyed || started) return;
      started = true;

      let gotSnapshot = false;
      const healthTimer = setTimeout(() => {
        if (destroyed || !started || gotSnapshot) return;
        setBadge('pending', '응답 대기 중…');
        showBanner(
          'Firestore에 설정은 적용됐지만 12초 동안 응답이 없습니다. 네트워크, projectId, 로그인 상태, 그리고 Firestore Database가 실제로 만들어져 있는지 확인해 주세요.'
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
            noteSnapshot();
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
            noteSnapshot();
            const arr = snap.docs.map((d) => normalizeTask({ id: d.id, ...d.data() }));
            listeners.tasks.forEach((f) => f(arr));
          },
          onListenError
        )
      );

      // 일정은 날짜 · 시간으로 화면에서 정렬한다. (정렬 쿼리는 time 필드가 없는 문서를 빠뜨린다)
      unsubs.push(
        fs.onSnapshot(col('events'), (snap) => {
          if (destroyed) return;
          noteSnapshot();
          const arr = sortEvents(snap.docs.map((d) => normalizeEvent({ id: d.id, ...d.data() })));
          listeners.events.forEach((f) => f(arr));
        }, onListenError)
      );
    },

    stop() {
      started = false;
      unsubs.forEach((u) => { try { u(); } catch (e) {} });
      unsubs = [];
    },

    destroy() {
      destroyed = true;
      backend.stop();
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

    async addEvent(ev) {
      const now = Date.now();
      await fs.addDoc(col('events'), { ...ev, createdAt: now, updatedAt: now });
    },

    async deleteEvent(id) {
      await fs.deleteDoc(docRef('events', id));
    },

    reset() {},
  };

  return backend;
}

/** 연결 테스트: 실제로 한 번 쓰고 다시 읽어 와서 "서버까지 닿는지"를 확인한다. */
async function testFirebase(cfg, officeId) {
  const { fs, db, authMod, auth } = await loadFirebase(cfg);

  const pingRef = fs.doc(db, 'office', officeId, 'meta', 'connectionTest');
  const stamp = Date.now();

  if (auth) { try { await authMod.getRedirectResult(auth); } catch (e) {} }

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
    return '권한이 없습니다(permission-denied). Firestore 보안 규칙에서 허용된 계정으로 로그인했는지, 규칙에 그 이메일이 들어 있는지 확인해 주세요.';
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

function authErrorText(err) {
  const code = (err && (err.code || '')) || '';
  if (code.includes('popup-closed-by-user')) return '로그인 창을 닫았습니다.';
  if (code.includes('popup-blocked') || code.includes('cancelled-popup-request')) return '팝업이 차단됐습니다. 다시 눌러 주세요.';
  if (code.includes('operation-not-allowed')) return '이 로그인 방식이 Firebase에서 꺼져 있습니다. Authentication → Sign-in method 에서 Google과 이메일/비밀번호를 모두 사용 설정해 주세요.';
  if (code.includes('unauthorized-domain')) return '이 도메인이 승인되지 않았습니다. Authentication → Settings → 승인된 도메인에 maverick-yun.github.io 를 추가해 주세요.';
  if (code.includes('network-request-failed')) return '네트워크 오류로 로그인하지 못했습니다.';

  // 이메일 · 비밀번호 로그인
  if (code.includes('invalid-credential') || code.includes('invalid-login-credentials') || code.includes('wrong-password')) {
    return '이메일 또는 비밀번호가 맞지 않습니다. 다시 확인해 주세요.';
  }
  if (code.includes('user-not-found')) {
    return '이 이메일로 등록된 계정이 없습니다. 허용 목록에 있는 이메일인지 확인하고, 처음이라면 아래 "재설정 메일 받기"로 비밀번호를 만들어 주세요.';
  }
  if (code.includes('invalid-email')) return '이메일 형식이 올바르지 않습니다.';
  if (code.includes('missing-email')) return '이메일을 입력해 주세요.';
  if (code.includes('missing-password')) return '비밀번호를 입력해 주세요.';
  if (code.includes('weak-password')) return '비밀번호가 너무 짧습니다. 6자 이상으로 정해 주세요.';
  if (code.includes('email-already-in-use')) return '이미 쓰고 있는 이메일입니다.';
  if (code.includes('too-many-requests')) return '시도가 너무 많아 잠시 막혔습니다. 1~2분 뒤에 다시 시도해 주세요.';
  if (code.includes('user-disabled')) return '이 계정은 Firebase에서 사용 중지되어 있습니다. Authentication → Users 에서 상태를 확인해 주세요.';
  if (code.includes('user-token-expired') || code.includes('requires-recent-login')) return '로그인 정보가 만료되었습니다. 다시 로그인해 주세요.';

  if (code.includes('internal-error')) return '로그인 중 문제가 생겼습니다: ' + ((err && err.message) || code);
  return (err && err.message) || String(err);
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

function normalizeEvent(e) {
  return {
    id: e.id,
    title: String(e.title || e.name || '(제목 없음)'),
    date: parseDay(e.date) ? String(e.date).trim().slice(0, 10) : dayStr(new Date(toMs(e.createdAt) || Date.now())),
    time: normTime(e.time),
    owner: personKey(e.owner || e.who || 'all', 'all'),
    note: String(e.note || ''),
    createdAt: toMs(e.createdAt) || Date.now(),
    updatedAt: toMs(e.updatedAt) || toMs(e.createdAt) || Date.now(),
  };
}

/** 날짜 → 시간 오름차순. 시간이 없는 하루 종일 일정은 그날 맨 앞에 온다. */
function sortEvents(list) {
  return (list || []).slice().sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || '')) ||
    String(a.time || '').localeCompare(String(b.time || '')) ||
    a.createdAt - b.createdAt);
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
      <article class="agent-card agent" style="--agent:${def.color}" data-agent="${def.id}" data-id="${def.id}">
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
      <div class="msg ${mine ? 'mine' : ''}" data-from="${esc(m.from)}" style="--who:${who.color}">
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
    <article class="task tag-${esc(t.assignee)}" style="--who:${who.color}" data-task="${esc(t.id)}" data-assignee="${esc(t.assignee)}">
      <span class="assignee tag-${esc(t.assignee)}">${esc(who.icon)} ${esc(who.name)}</span>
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

function ddayInfo(ev) {
  const diff = daysFromToday(ev.date);
  if (diff === null) return { text: '날짜 없음', kind: 'none' };
  if (diff < 0) return { text: '지남', kind: 'past' };
  if (diff === 0) return { text: '오늘', kind: 'today' };
  if (diff === 1) return { text: '내일', kind: 'soon' };
  return { text: `D-${diff}`, kind: diff <= 7 ? 'soon' : 'far' };
}

function ownerOf(id) {
  if (id === 'all') return { name: '전체', icon: '👥', color: '#94a3b8' };
  return PEOPLE[id] || { name: id || '전체', icon: '🤖', color: '#94a3b8' };
}

function renderEvents() {
  const list = sortEvents(state.events);
  const box = $('#eventList');
  if (!box) return;
  $('#eventCount').textContent = list.length;

  if (!list.length) {
    box.innerHTML = `<div class="event-empty"><span>📅</span>아직 일정이 없어요.<br>위에서 첫 일정을 추가해 보세요.</div>`;
    return;
  }

  box.innerHTML = list.map((ev) => {
    const who = ownerOf(ev.owner);
    const dd = ddayInfo(ev);
    return `
      <article class="event ${dd.kind === 'past' ? 'past' : ''} tag-${esc(ev.owner)}" style="--who:${who.color}" data-event="${esc(ev.id)}" data-owner="${esc(ev.owner)}">
        <span class="dday" data-kind="${dd.kind}">${esc(dd.text)}</span>
        <div class="event-main">
          <p class="event-title">${esc(ev.title)}</p>
          <div class="event-meta">
            <span class="when">${esc(eventWhen(ev))}</span>
            <span class="owner-badge tag-${esc(ev.owner)}">${esc(who.icon)} ${esc(who.name)}</span>
            ${ev.note ? `<span class="event-note">${esc(ev.note)}</span>` : ''}
          </div>
        </div>
        <button class="event-del" data-act="del-event" data-id="${esc(ev.id)}" title="일정 삭제" aria-label="일정 삭제">✕</button>
      </article>`;
  }).join('');
}

function renderAll() {
  renderAgents();
  renderFeed();
  renderBoard();
  renderEvents();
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

function updateUserChip() {
  const chip = $('#userChip');
  const show = state.mode === 'firebase' && !!state.user;
  chip.hidden = !show;
  if (show) {
    $('#userEmail').textContent = state.user.displayName
      ? `${state.user.displayName} · ${state.user.email}`
      : state.user.email;
  }
  $('#settingsBtn').textContent = state.mode === 'firebase' ? '⚙️ 설정' : '⚙️ Firebase 연결';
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

/* -------------------------------- 잠금 -------------------------------- */

async function hashPin(pin) {
  const raw = 'ai-office|' + String(pin);
  try {
    if (window.crypto && crypto.subtle && crypto.subtle.digest) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* 아래 대체 해시로 */ }
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) { h ^= raw.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'fnv' + h.toString(16);
}

function readPinHash() {
  try { return localStorage.getItem(LS_PIN) || ''; } catch (e) { return ''; }
}
function setPinHash(h) {
  try {
    if (h) localStorage.setItem(LS_PIN, h);
    else localStorage.removeItem(LS_PIN);
  } catch (e) {}
}
function setUnlocked(v) {
  state.unlocked = !!v;
  try {
    if (v) sessionStorage.setItem(SS_UNLOCK, '1');
    else sessionStorage.removeItem(SS_UNLOCK);
  } catch (e) {}
}

function refreshPinState() {
  state.pinEnabled = !!readPinHash();
  const el = $('#pinState');
  if (el) el.textContent = state.pinEnabled ? '지금 이 기기는 PIN 잠금이 켜져 있어요.' : 'PIN 잠금이 꺼져 있어요.';
}

function showLockError(msg) {
  const el = $('#lockErr');
  if (!el) return;
  if (!msg) { el.hidden = true; el.textContent = ''; return; }
  el.textContent = msg;
  el.hidden = false;
}

function updateLock() {
  const pinLocked = state.pinEnabled && !state.unlocked;
  const authLocked = needsAuth() && !state.user;
  const locked = pinLocked || authLocked;

  state.locked = locked;
  const screen = $('#lockscreen');
  screen.hidden = !locked;
  document.body.classList.toggle('is-locked', locked);

  $('#pinForm').hidden = !pinLocked;
  $('#googleBox').hidden = !authLocked;
  $('#emailOr').hidden = !authLocked;
  $('#emailForm').hidden = !authLocked;

  if (authLocked) {
    $('#lockTitle').textContent = '대표님만 들어올 수 있는 오피스';
    $('#lockDesc').textContent = '허용된 계정으로 로그인하면 오피스가 열립니다.';
    $('#googleNote').textContent = state.allowedEmails.length
      ? '허용 계정: ' + state.allowedEmails.join(', ')
      : '';
    $('#lockFootNote').textContent = '데이터는 Firebase 보안 규칙으로 보호됩니다.';
  } else if (pinLocked) {
    $('#lockTitle').textContent = '이 기기는 잠겨 있어요';
    $('#lockDesc').textContent = 'PIN을 입력하면 오피스가 열립니다.';
    $('#lockFootNote').textContent = 'PIN은 이 브라우저에만 저장됩니다.';
  }

  if (!locked) {
    showLockError('');
    const pw = $('#emailPw');
    if (pw) pw.value = '';
  }

  // 잠금 상태에서는 "연결됨" 보다는 "로그인 필요"가 사실에 가깝다.
  if (authLocked) setBadge('pending', '로그인 필요');
  else if (!locked) updateConnBadge();

  renderModalStatus();
}

/** 잠글 때는 화면에 남아 있는 내용도 지운다. */
function clearOfficeView() {
  state.agents = {};
  state.messages = [];
  state.tasks = [];
  state.events = [];
  const feed = $('#feed');
  if (feed) delete feed.dataset.rendered;
  renderAll();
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
  be.on('events', (list) => {
    state.events = list;
    renderEvents();
  });
}

function connectDemo() {
  if (state.backend) state.backend.destroy();
  state.mode = 'demo';
  state.cfg = null;
  state.listenError = '';
  state.user = null;
  state.auth = null;
  state.authMod = null;
  const be = createDemoBackend();
  state.backend = be;
  bindBackend(be);

  // PIN 잠금 상태면 내용은 열지 않고 잠금 화면만 보여 준다.
  updateLock();
  if (!state.locked) be.start();
  else be.stop();

  updateConnBadge();
  updateUserChip();
  return be;
}

async function connectFirebase(cfg, officeId, opts = {}) {
  opts = opts || {};
  setBadge('pending', '연결 중…');
  try {
    const be = await createFirebaseBackend(cfg, officeId);
    if (state.backend) state.backend.destroy();
    state.backend = be;
    state.mode = 'firebase';
    state.cfg = cfg;
    state.officeId = officeId;
    state.listenError = '';
    if (opts.allowedEmails !== undefined) {
      state.allowedEmails = normalizeEmails(opts.allowedEmails);
    }
    state.authMod = be.authMod;
    state.auth = be.auth;
    bindBackend(be);
    saveConfig({
      mode: 'firebase',
      firebaseConfig: cfg,
      officeId,
      allowedEmails: state.allowedEmails,
    });
    startAuthWatch();
    updateConnBadge();
    updateUserChip();
    if (!opts.silent) toast('Firebase 연결 완료 · 로그인 확인 중', 'ok');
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

function startAuthWatch() {
  const { authMod, auth } = state;
  if (!authMod || !auth) return;

  if (!state.authWatched) {
    state.authWatched = true;
    authMod.onAuthStateChanged(auth, (user) => {
      handleAuthState(user);
    });
  }
  // 리다이렉트 로그인(모바일) 결과 회수
  authMod.getRedirectResult(auth).catch(() => {});
}

function handleAuthState(user) {
  state.authReady = true;

  if (!user) {
    state.user = null;
    applyGate();
    return;
  }

  const email = String(user.email || '').toLowerCase();
  if (state.allowedEmails.length && state.allowedEmails.indexOf(email) === -1) {
    state.user = null;
    applyGate();
    showLockError(`이 계정(${email})은 허용 목록에 없습니다. ${state.allowedEmails.join(', ')} 로 로그인해 주세요.`);
    if (state.authMod && state.auth) state.authMod.signOut(state.auth).catch(() => {});
    return;
  }

  state.user = {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName || '',
    photoURL: user.photoURL || '',
  };
  applyGate();
}

/** 로그인 여부에 따라 리스너를 켜고 끈다. */
function applyGate() {
  const be = state.backend;
  updateLock();
  updateUserChip();
  if (state.locked) clearOfficeView();
  if (!be) return;
  if (!state.locked) {
    if (!be.started) be.start();
  } else if (be.started) {
    be.stop();
  }
}

async function signInGoogle() {
  if (!state.authMod || !state.auth) {
    showLockError('Firebase 연결이 먼저 필요합니다. ⚙️ 설정에서 연결해 주세요.');
    return;
  }
  const btn = $('#googleBtn');
  btn.disabled = true;
  showLockError('');
  const provider = new state.authMod.GoogleAuthProvider();
  try {
    await state.authMod.signInWithPopup(state.auth, provider);
  } catch (err) {
    const code = (err && err.code) || '';
    if (code.includes('popup-closed-by-user')) {
      // 사용자가 그냥 취소한 경우
    } else if (code.includes('popup-blocked') || code.includes('operation-not-supported')) {
      try { await state.authMod.signInWithRedirect(state.auth, provider); }
      catch (e2) { showLockError(authErrorText(e2)); }
    } else {
      showLockError(authErrorText(err));
    }
  } finally {
    btn.disabled = false;
  }
}

function isValidEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || ''));
}

/** 이메일 · 비밀번호 로그인. 허용 목록 확인과 잠금 해제는 onAuthStateChanged 가 맡는다. */
async function signInEmail(ev) {
  if (ev && ev.preventDefault) ev.preventDefault();
  if (!state.authMod || !state.auth) {
    showLockError('Firebase 연결이 먼저 필요합니다. ⚙️ 설정에서 연결해 주세요.');
    return;
  }

  const emailField = $('#emailInput');
  const pwField = $('#emailPw');
  const email = String(emailField.value || '').trim().toLowerCase();
  const pw = String(pwField.value || '');

  if (!email) { showLockError('이메일을 입력해 주세요.'); emailField.focus(); return; }
  if (!isValidEmail(email)) { showLockError('이메일 형식이 올바르지 않습니다.'); emailField.focus(); return; }
  if (!pw) { showLockError('비밀번호를 입력해 주세요.'); pwField.focus(); return; }

  const btn = $('#emailBtn');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = '로그인 중…';
  showLockError('');
  try {
    await state.authMod.signInWithEmailAndPassword(state.auth, email, pw);
    pwField.value = '';
  } catch (err) {
    showLockError(authErrorText(err));
    pwField.focus();
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

/** 비밀번호가 없거나 잊은 경우: 재설정 메일로 비밀번호를 새로 정한다. */
async function sendPasswordReset() {
  if (!state.authMod || !state.auth) {
    showLockError('Firebase 연결이 먼저 필요합니다. ⚙️ 설정에서 연결해 주세요.');
    return;
  }
  const emailField = $('#emailInput');
  let email = String(emailField.value || '').trim().toLowerCase();
  if (!email) email = String(state.allowedEmails[0] || '').trim().toLowerCase();
  if (!email) {
    showLockError('재설정 메일을 받을 이메일을 위 칸에 입력해 주세요.');
    emailField.focus();
    return;
  }
  if (!isValidEmail(email)) { showLockError('이메일 형식이 올바르지 않습니다.'); emailField.focus(); return; }

  const btn = $('#emailResetBtn');
  btn.disabled = true;
  showLockError('');
  try {
    await state.authMod.sendPasswordResetEmail(state.auth, email);
    emailField.value = email;
    toast(`${email} 로 재설정 메일을 보냈습니다. 메일함(스팸함도)에서 링크를 눌러 비밀번호를 정해 주세요.`, 'ok');
  } catch (err) {
    showLockError(authErrorText(err));
  } finally {
    btn.disabled = false;
  }
}

async function signOutUser() {
  try {
    if (state.authMod && state.auth) await state.authMod.signOut(state.auth);
    toast('로그아웃했어요');
  } catch (e) {
    toast('로그아웃 실패: ' + authErrorText(e), 'err');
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
  const allowedEmails = normalizeEmails(
    (saved && saved.allowedEmails) || fileCfg.allowedEmails || []
  );
  if (saved && saved.mode === 'demo') return { firebaseConfig: null, officeId, allowedEmails };
  if (saved && saved.firebaseConfig && saved.firebaseConfig.apiKey) {
    return { firebaseConfig: saved.firebaseConfig, officeId: saved.officeId || officeId, allowedEmails };
  }
  if (fileCfg.firebaseConfig && fileCfg.firebaseConfig.apiKey) {
    return { firebaseConfig: fileCfg.firebaseConfig, officeId, allowedEmails };
  }
  return { firebaseConfig: null, officeId, allowedEmails };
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
    const who = state.user && state.user.email ? state.user.email : '로그인 전';
    const lock = state.allowedEmails.length
      ? `허용 계정 ${state.allowedEmails.length}개`
      : '잠금 없음';
    el.innerHTML = `<span>🟢</span><div><b>Firebase 실시간 연결됨</b><br>
      프로젝트 <b>${esc(state.cfg ? state.cfg.projectId : '-')}</b> · 오피스 <b>${esc(state.officeId)}</b><br>
      로그인 <b>${esc(who)}</b> · ${esc(lock)}</div>`;
  } else {
    el.innerHTML = `<span>🟡</span><div><b>데모 모드 (로컬)</b><br>
      지금은 이 브라우저에만 저장됩니다. Firebase를 연결하면 뮤즈 · 듀엣 · 닷츠와 같은 데이터를 실시간으로 씁니다.</div>`;
  }
}

function showTest(text, ok) {
  const el = $('#testResult');
  el.hidden = false;
  el.className = 'inline-result ' + (ok ? 'ok' : 'err');
  el.textContent = text;
}

function readEmailsField() {
  const el = $('#emailsInput');
  return el ? normalizeEmails(el.value) : state.allowedEmails.slice();
}

function rulesText() {
  const emails = readEmailsField();
  const list = emails.length ? emails : ['dolmeng21@gmail.com'];
  const arr = list.map((e) => `'${e}'`).join(', ');
  return `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // 이 오피스 경로만, 로그인한 사람 중 허용된 이메일에게만 열어 줍니다.
    match /office/{officeId}/{document=**} {
      allow read, write: if request.auth != null
        && request.auth.token.email in [${arr}];
    }

  }
}`;
}

function schemaText() {
  const oid = ($('#officeIdInput') && $('#officeIdInput').value.trim()) || state.officeId || 'default';
  const emails = readEmailsField();
  const loginBlock = emails.length
    ? `0. 로그인 (필수)
   이 오피스는 허용된 계정만 읽고 쓸 수 있어. 로그인하지 않으면 모든 요청이 거부돼.
   허용 계정: ${emails.join(', ')}

   import { getAuth, signInWithEmailAndPassword } from
     'https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-auth.js';
   const auth = getAuth(app);
   // Firebase 콘솔 → Authentication → Sign-in method 에서 Email/Password 를 켜고,
   // 위 허용 계정을 Users 에 추가해 둔 뒤 아래처럼 로그인해.
   await signInWithEmailAndPassword(auth, '${emails[emails.length - 1]}', '비밀번호');

`
    : '0. 로그인 : 이 오피스에는 아직 로그인 잠금이 없어. (설정에서 허용 이메일을 넣으면 잠긴다)\n\n';

  return `[AI 오피스 공유 규칙]

너와 나는 하나의 Firebase Firestore를 공유해서 실시간으로 협업해.
오피스 ID: ${oid}

${loginBlock}1. 데이터 경로 (Firestore)
   - 에이전트 : office/${oid}/agents/{pickle|muse|duet|dots}
       { name, icon, role, status, task, updatedAt }
       status = "working" | "meeting" | "idle" | "break"
   - 메시지   : office/${oid}/messages/{autoId}
       { from, to, text, createdAt }
       from = "user" | "pickle" | "muse" | "duet" | "dots"
       to   = "all"  | "pickle" | "muse" | "duet" | "dots"
   - 태스크   : office/${oid}/tasks/{autoId}
       { title, assignee, status, createdAt, updatedAt }
       assignee = "pickle" | "muse" | "duet" | "dots" | "all"
       status   = "todo" | "doing" | "done"
   - 일정     : office/${oid}/events/{autoId}
       { title, date, time, owner, note, createdAt, updatedAt }
       date  = "YYYY-MM-DD"   (예: "2026-12-18")
       time  = "HH:MM"        (하루 종일이면 "")
       owner = "all" | "user" | "pickle" | "muse" | "duet" | "dots"

2. 시간 값은 모두 epoch 밀리초 숫자로 써 줘. (예: Date.now())

3. 너(뮤즈/듀엣/닷츠)의 상태는 네 문서만 갱신해. 다른 에이전트 문서는 건드리지 마.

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

// (5) 공유 일정 추가 (날짜 · 시간 · 등록자)
await addDoc(col('events'), {
  title: '주간 회의', date: '2026-12-18', time: '16:00',
  owner: 'muse', note: '', createdAt: Date.now(), updatedAt: Date.now()
});

5. 요약: 사장님이 웹 오피스에 남긴 지시(to 가 나인 메시지)를 읽고,
   진행 상황은 내 상태(task)와 태스크 보드, 그리고 메시지로 알려 줘.`;
}

function refreshRules() {
  const rp = $('#rulesPre');
  const sp = $('#schemaPre');
  if (rp) rp.textContent = rulesText();
  if (sp) sp.textContent = schemaText();
}

function openSettings() {
  renderModalStatus();
  const cfg = state.cfg || (loadConfig() || {}).firebaseConfig;
  if (cfg) $('#cfgInput').value = JSON.stringify(cfg, null, 2);
  $('#officeIdInput').value = state.officeId || 'default';
  $('#emailsInput').value = state.allowedEmails.join(', ');
  refreshPinState();
  refreshRules();
  $('#testResult').hidden = true;
  $('#settingsModal').hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => { if (!cfg) $('#cfgInput').focus(); }, 60);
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

async function addEvent(e) {
  e.preventDefault();
  const dateEl = $('#eventDate');
  const timeEl = $('#eventTime');
  const titleEl = $('#eventTitle');
  const title = titleEl.value.trim();
  const date = (dateEl.value || '').trim() || dayStr();

  if (!title) { toast('일정 제목을 입력해 주세요.', 'err'); titleEl.focus(); return; }
  if (!parseDay(date)) { toast('날짜를 골라 주세요.', 'err'); dateEl.focus(); return; }

  const owner = $('#eventOwner').value || 'all';
  const btn = $('#eventForm button[type="submit"]');
  if (btn) btn.disabled = true;
  try {
    await state.backend.addEvent({ title, date, time: normTime(timeEl.value), owner, note: '' });
    titleEl.value = '';
    timeEl.value = '';
    titleEl.focus();
    toast('일정을 추가했어요', 'ok');
  } catch (err) {
    toast('추가 실패: ' + describeError(err), 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function removeEvent(id) {
  const ev = state.events.find((x) => x.id === id);
  if (!ev) return;
  if (!window.confirm(`"${ev.title}" 일정을 삭제할까요?`)) return;
  try { await state.backend.deleteEvent(id); toast('일정을 삭제했어요'); }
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
  $('#lockSettingsBtn').addEventListener('click', openSettings);
  $('#closeSettings').addEventListener('click', closeSettings);
  $('#settingsModal').addEventListener('click', (e) => {
    if (e.target.id === 'settingsModal') closeSettings();
  });
  $('#bannerClose').addEventListener('click', hideBanner);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#settingsModal').hidden) closeSettings();
  });

  // 로그인 / 로그아웃
  $('#googleBtn').addEventListener('click', signInGoogle);
  $('#emailForm').addEventListener('submit', signInEmail);
  $('#emailResetBtn').addEventListener('click', sendPasswordReset);
  $('#logoutBtn').addEventListener('click', signOutUser);

  // PIN
  $('#pinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = $('#pinInput').value.trim();
    if (!val) return;
    const want = readPinHash();
    const got = await hashPin(val);
    if (got === want) {
      setUnlocked(true);
      $('#pinInput').value = '';
      showLockError('');
      applyGate();
    } else {
      showLockError('PIN이 맞지 않습니다.');
      $('#pinInput').value = '';
      $('#pinInput').focus();
    }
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

  // 공유 일정
  $('#eventForm').addEventListener('submit', addEvent);
  $('#eventList').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act="del-event"]');
    if (btn) removeEvent(btn.dataset.id);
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
  $('#emailsInput').addEventListener('input', refreshRules);

  $('#testBtn').addEventListener('click', async () => {
    const btn = $('#testBtn');
    let cfg;
    try { cfg = parseFirebaseConfig($('#cfgInput').value); }
    catch (err) { showTest('❌ ' + err.message, false); return; }
    const officeId = ($('#officeIdInput').value || 'default').trim() || 'default';
    const emails = readEmailsField();

    if (emails.length && !state.user) {
      showTest('ℹ️ 허용 이메일이 설정되어 있습니다. "저장하고 연결" 후 Google 로그인을 마치고 다시 테스트해 주세요. (로그인 전에는 규칙이 쓰기를 막습니다)', true);
      return;
    }

    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = '확인 중…';
    try {
      await withTimeout(testFirebase(cfg, officeId), 12000, 'timeout');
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
    const emails = readEmailsField();
    const btn = $('#saveBtn');
    btn.disabled = true;
    btn.textContent = '연결 중…';
    const ok = await connectFirebase(cfg, officeId, { modal: true, allowedEmails: emails });
    btn.disabled = false;
    btn.textContent = '저장하고 연결';
    if (ok) {
      showTest(`✅ 연결 완료! 프로젝트 ${cfg.projectId} · 오피스 ${officeId}`
        + (emails.length ? `\n🔒 허용 계정 ${emails.length}개 — 로그인 화면에서 Google 로그인을 마쳐 주세요.` : ''), true);
      setTimeout(() => { closeSettings(); renderAll(); }, 900);
    }
  });

  $('#disconnectBtn').addEventListener('click', () => {
    saveConfig({ mode: 'demo', officeId: state.officeId, allowedEmails: state.allowedEmails });
    connectDemo();
    $('#testResult').hidden = true;
    toast('데모 모드로 돌아왔어요');
    renderModalStatus();
  });

  // PIN 관리
  $('#pinSaveBtn').addEventListener('click', async () => {
    const val = $('#pinSetInput').value.trim();
    if (!/^\d{4,8}$/.test(val)) { toast('PIN은 숫자 4~8자리로 정해 주세요.', 'err'); return; }
    setPinHash(await hashPin(val));
    $('#pinSetInput').value = '';
    refreshPinState();
    toast('PIN 잠금을 켰어요. 다음부터 이 기기에서 PIN을 물어봅니다.', 'ok');
  });

  $('#pinClearBtn').addEventListener('click', () => {
    setPinHash('');
    setUnlocked(true);
    refreshPinState();
    toast('PIN 잠금을 해제했어요');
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
  const now = new Date();
  $('#clock').textContent = clockNow(now);

  // 자정을 넘기면 D-day 배지와 날짜 기본값을 새로 계산한다.
  const today = dayStr(now);
  if (state.eventDay !== today) {
    state.eventDay = today;
    const dateEl = $('#eventDate');
    if (dateEl && !dateEl.value) dateEl.value = today;
    if (state.backend && !state.locked) renderEvents();
  }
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
  $('#eventDate').value = dayStr();

  // 기기 PIN 잠금 상태 읽기
  state.pinEnabled = !!readPinHash();
  try { state.unlocked = sessionStorage.getItem(SS_UNLOCK) === '1'; } catch (e) { state.unlocked = false; }

  const resolved = resolveConfig();
  state.officeId = resolved.officeId;
  state.allowedEmails = resolved.allowedEmails;

  if (resolved.firebaseConfig) {
    // 로그인 잠금이 켜져 있으면 내용을 그리기 전에 잠금 화면만 보여 준다.
    const ok = await connectFirebase(resolved.firebaseConfig, resolved.officeId, {
      silent: true, allowedEmails: resolved.allowedEmails,
    });
    if (!ok) connectDemo();
  } else {
    connectDemo();
  }

  updateLock();
  updateUserChip();
  if (!state.locked) renderAll();

  tick();
  setInterval(tick, 1000);
  setInterval(refreshTimes, 30000);
}

boot();
