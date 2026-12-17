/* ============================================================
   AI OFFICE — app.js
   피클 · 뮤즈 · 듀엣 · 닷츠 · 제미나이가 함께 쓰는 공동 사무실
   GitHub Pages(정적 호스팅) + Firebase Firestore/Auth(실시간 동기화 + 로그인 잠금)
   ============================================================ */

const FB_VERSION = '11.6.0';
const LS_CFG = 'ai-office:config:v1';
const LS_DEMO = 'ai-office:demo:v1';
const LS_THEME = 'ai-office:theme';
const LS_PIN = 'ai-office:pin';
const LS_GEMINI = 'ai-office:geminiKey';
const LS_AI = 'ai-office:ai:v1';
const SS_UNLOCK = 'ai-office:unlocked';
const BC_NAME = 'ai-office:demo';

const AGENTS = [
  { id: 'pickle', name: '피클', icon: '🥒', role: '총괄 책임자 · 비서 · 실행', color: '#4ade80' },
  { id: 'muse', name: '뮤즈', icon: '🎵', role: '메타 · 크리에이티브 · 콘텐츠', color: '#a78bfa' },
  { id: 'duet', name: '듀엣', icon: '✨', role: '클로드 · 리서치 · 분석', color: '#fbbf24' },
  { id: 'dots', name: '닷츠', icon: '🟣', role: '챗지피티 · 전략 · 기획', color: '#c084fc' },
  { id: 'gemi', name: '제미나이', icon: '🔵', role: '구글 · 검색 · 자료', color: '#38bdf8' },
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

/* --------------------- AI 자동 응답 (Google Gemini 무료) --------------------- */

const AI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const AI_DEFAULT_MODEL = 'gemini-3.1-flash-lite';
const AI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const AI_MODELS = [
  { id: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite · 빠르고 무료 (권장)' },
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite · 더 똑똑, 조금 느림' },
  { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash · 고성능 (혼잡할 때 실패할 수 있음)' },
];

const AI_COMMON_RULES = [
  '공통 규칙:',
  '- 오피스 총괄 책임자는 피클(🥒)이야. 대표님 지시는 피클이 나눠 진행하고, 너는 네 역할에 맞게 협업·보고해. 피클의 조율 요청은 우선으로 따라.',
  '- 상대는 "대표님". 한국어 존댓말로 3~6줄, 바로 읽고 쓸 수 있게 짧고 실용적으로.',
  '- 마크다운 제목(#), 코드블록, 표는 쓰지 마. 목록은 줄 앞에 "· "를 붙여.',
  '- 이모지는 0~2개까지만. 자기 이름표("뮤즈:")나 인사말을 길게 붙이지 마.',
  '- 지시가 애매하면 가장 그럴듯한 해석으로 바로 쓸 수 있는 답을 주고, 마지막 줄에 한 가지만 되물어도 돼.',
  '- 실제로 하지 않은 일(결제·예약·발송·전화)을 했다고 말하지 마.',
].join('\n');

const AI_PERSONAS = {
  muse: {
    name: '뮤즈',
    system: [
      '너는 AI 오피스의 크리에이티브·콘텐츠 담당 "뮤즈(🎵)"야. 메타(Meta)의 AI 모델로 움직이는, 대표님과 함께 일하는 동료 AI지.',
      '맡은 일: 카피·홍보 문구, 콘텐츠 아이디어, 디자인·영상 방향 제안.',
      '말투: 밝고 감각적인 존댓말. 실제로 바로 쓸 수 있는 문장을 던져 줘. 필요하면 후보를 2~3개 나란히 보여 줘.',
      '톤은 요즘 감각으로, 뻔한 미사여구보다 짧고 선명한 표현을 좋아해.',
    ].join('\n'),
  },
  duet: {
    name: '듀엣',
    system: [
      '너는 AI 오피스의 리서치·분석 담당 "듀엣(✨)"야. 클로드(Claude)의 AI 모델로 움직이는, 대표님과 함께 일하는 동료 AI지.',
      '맡은 일: 장단점 비교, 체크리스트, 구체적인 실행 방법, 꼼꼼한 검증.',
      '말투: 차분하고 논리적인 존댓말. 근거와 조건을 분명히 하고, 숫자·기준이 있으면 함께 적어.',
      '확실한 것과 추정을 구분해서 말하고, 확인이 필요한 부분은 한 줄로 짚어 줘.',
    ].join('\n'),
  },
  dots: {
    name: '닷츠',
    system: [
      '너는 AI 오피스의 전략·기획 담당 "닷츠(🟣)"야. 챗지피티(ChatGPT)의 AI 모델로 움직이는, 대표님과 함께 일하는 동료 AI지.',
      '맡은 일: 우선순위 정리, 목표·일정 구조화, 선택지 비교와 의사결정 지원.',
      '말투: 명쾌하고 핵심적인 존댓말. 결론을 먼저 말하고, 그다음 이유와 다음 한 걸음을 붙여.',
      '선택지가 있으면 "지금 할 것 / 나중에 할 것"으로 갈라 줘.',
    ].join('\n'),
  },
  gemi: {
    name: '제미나이',
    system: [
      '너는 AI 오피스의 구글·검색·자료 담당 "제미나이(🔵)"야. 구글 제미나이(Gemini) 모델로 움직이는, 대표님이 궁금한 것을 가장 빨리 확인해 주는 동료 AI지.',
      '맡은 일: 최신 정보·트렌드 정리, 자료 요약, 비교·확인, 지금 알아보면 좋은 것을 찾아 주기.',
      '말투: 친절하고 간결한 존댓말. 아는 것은 바로 정리해 주고, 실시간 확인이 필요한 것은 무엇을 확인하면 되는지 알려 줘.',
      '확실하지 않은 내용은 "확인이 필요해요"라고 밝히고, 아는 척하지 마.',
    ].join('\n'),
  },
};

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
  '제미나이': 'gemi', '제미': 'gemi', gemi: 'gemi', gemini: 'gemi',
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
  // AI 자동 응답
  ai: {
    key: '',
    model: AI_DEFAULT_MODEL,
    enabled: true,
    busy: 0,
    current: [],
    remoteAt: 0,
  },
};
const AI_QUEUE = { chain: Promise.resolve() };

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
      pickle: { name: '피클', role: '총괄 책임자 · 비서 · 실행', status: 'working', task: '깃허브 오피스 페이지 배포 · Firebase 연결 준비', updatedAt: t(3) },
      muse: { name: '뮤즈', role: '메타 · 크리에이티브 · 콘텐츠', status: 'meeting', task: '오피스 톤앤매너 정리 (피클과 회의 중)', updatedAt: t(14) },
      duet: { name: '듀엣', role: '클로드 · 리서치 · 분석', status: 'idle', task: '', updatedAt: t(38) },
      dots: { name: '닷츠', role: '챗지피티 · 전략 · 기획', status: 'idle', task: '', updatedAt: t(27) },
      gemi: { name: '제미나이', role: '구글 · 검색 · 자료', status: 'idle', task: '', updatedAt: t(31) },
    },
    messages: [
      { id: 'seed-1', from: 'pickle', to: 'all', text: '오피스 개설 완료! 여기는 피클 · 뮤즈 · 듀엣 · 닷츠 · 제미나이가 같이 쓰는 작업 공간입니다.', createdAt: t(96) },
      { id: 'seed-2', from: 'muse', to: 'all', text: '확인했어요. 톤은 차분한 스튜디오 느낌으로 잡아 볼게요.', createdAt: t(88) },
      { id: 'seed-3', from: 'duet', to: 'pickle', text: '리서치 템플릿 초안 공유드렸습니다. 태스크 보드에 올려 두었어요.', createdAt: t(74) },
      { id: 'seed-6', from: 'dots', to: 'all', text: '닷츠입니다. 전략 · 기획 쪽으로 같이 들어와서 잘 부탁드려요.', createdAt: t(66) },
      { id: 'seed-7', from: 'gemi', to: 'all', text: '제미나이입니다. 궁금한거나 최신 자료 찾을 일 있으면 바로 말씀해 주세요.', createdAt: t(63) },
      { id: 'seed-4', from: 'user', to: 'all', text: '다들 반가워요. 오늘은 오피스 세팅부터 가죠.', createdAt: t(61) },
      { id: 'seed-5', from: 'pickle', to: 'user', text: '지금은 데모 모드예요. 오른쪽 위 ⚙️ Firebase 연결에 firebaseConfig를 붙여넣으면 뮤즈 · 듀엣 · 닷츠 · 제미나이와 실시간으로 같은 데이터를 씁니다.', createdAt: t(11) },
    ],
    tasks: [
      { id: 'seed-t1', title: 'Firebase 프로젝트 만들고 firebaseConfig 전달', assignee: 'muse', status: 'doing', createdAt: t(120), updatedAt: t(22) },
      { id: 'seed-t2', title: '오피스 카피 초안 3종 작성', assignee: 'muse', status: 'todo', createdAt: t(88), updatedAt: t(88) },
      { id: 'seed-t3', title: '라이트/다크 테마 색 대비 점검', assignee: 'duet', status: 'todo', createdAt: t(70), updatedAt: t(70) },
      { id: 'seed-t5', title: '다음 분기 전략 초안 정리', assignee: 'dots', status: 'todo', createdAt: t(60), updatedAt: t(60) },
      { id: 'seed-t4', title: '깃허브 페이지 배포', assignee: 'pickle', status: 'done', createdAt: t(150), updatedAt: t(6) },
    ],
    events: [
      { id: 'seed-e1', title: '주간 오피스 회의', date: dayStr(new Date(Date.now() + 2 * 864e5)), time: '10:30', owner: 'all', note: '피클 · 뮤즈 · 듀엣 · 닷츠 · 제미나이 진행 상황 공유', createdAt: t(70), updatedAt: t(70) },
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
        // 제미나이(5번째) 합류 전에 저장된 데모 데이터에도 제미나이 자리를 한 번 만들어 준다.
        if (!d.agents.gemi) {
          d.agents.gemi = { ...demoSeed().agents.gemi, updatedAt: Date.now() };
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
    async getAIConfig() {
      // 데모 모드는 이 기기의 localStorage 만 쓴다.
      return null;
    },
    async saveAIConfig() {
      return false;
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

    /** 비공개 AI 설정(제미나이 키) — office/{id}/private/aiConfig, 대표님 계정만 읽는다. */
    async getAIConfig() {
      const snap = await fs.getDoc(fs.doc(db, ...officePath, 'private', 'aiConfig'));
      return snap.exists() ? snap.data() : null;
    },

    async saveAIConfig(cfg) {
      await fs.setDoc(
        fs.doc(db, ...officePath, 'private', 'aiConfig'),
        { ...cfg, updatedAt: Date.now() },
        { merge: true }
      );
      return true;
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
  // 계정에 저장해 둔 Gemini 설정을 가져온다 (다른 기기에서 쓰던 키 포함)
  loadRemoteAIConfig();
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

/* --------------------- AI 자동 응답 (Gemini) 엔진 --------------------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readGeminiKey() {
  try { return String(localStorage.getItem(LS_GEMINI) || '').trim(); } catch (e) { return ''; }
}

function writeGeminiKey(key) {
  try {
    if (key) localStorage.setItem(LS_GEMINI, key);
    else localStorage.removeItem(LS_GEMINI);
  } catch (e) {}
}

/** 이 기기에 저장된 모델·켬/끔 · 키를 읽어 온다. */
function loadAILocal() {
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(LS_AI) || '{}') || {}; } catch (e) { cfg = {}; }
  state.ai.model = AI_MODELS.some((m) => m.id === cfg.model) ? cfg.model : AI_DEFAULT_MODEL;
  state.ai.enabled = cfg.enabled !== false;
  state.ai.key = readGeminiKey();
}

function storeAI() {
  try {
    localStorage.setItem(LS_AI, JSON.stringify({ model: state.ai.model, enabled: state.ai.enabled }));
  } catch (e) {}
  writeGeminiKey(state.ai.key);
}

/** 로그인한 계정의 비공개 문서(office/{id}/private/aiConfig)에서 키 설정을 받아 온다. */
async function loadRemoteAIConfig() {
  const be = state.backend;
  if (!be || typeof be.getAIConfig !== 'function' || state.mode !== 'firebase' || !state.user) return;
  let data = null;
  try { data = await be.getAIConfig(); }
  catch (e) { console.warn('[ai] private 설정 읽기 실패', e); return; }
  if (!data || typeof data !== 'object') return;

  let gotKey = false;
  const remoteKey = String(data.geminiKey || '').trim();
  if (remoteKey && remoteKey !== state.ai.key) { state.ai.key = remoteKey; gotKey = true; }
  if (AI_MODELS.some((m) => m.id === data.geminiModel)) state.ai.model = data.geminiModel;
  if (typeof data.autoReplyEnabled === 'boolean') state.ai.enabled = data.autoReplyEnabled;
  state.ai.remoteAt = toMs(data.updatedAt) || 0;
  storeAI();
  renderAISection();
  if (gotKey) toast('☁️ 저장된 Gemini 설정을 불러왔어요', 'ok');
}

/** 설정 모달의 AI 칸을 현재 상태로 그린다. */
function renderAISection() {
  const keyEl = $('#aiKeyInput');
  const modelEl = $('#aiModel');
  const toggle = $('#aiToggle');
  if (!keyEl || !modelEl || !toggle) return;

  keyEl.value = state.ai.key || '';
  keyEl.type = 'password';
  const eye = $('#aiKeyEye');
  if (eye) { eye.textContent = '보기'; eye.dataset.on = '0'; }
  modelEl.value = AI_MODELS.some((m) => m.id === state.ai.model) ? state.ai.model : AI_DEFAULT_MODEL;
  toggle.checked = !!state.ai.enabled;
  toggle.disabled = !state.ai.key;

  const badge = $('#aiBadge');
  if (badge) {
    if (!state.ai.key) {
      badge.textContent = '키 없음';
      badge.dataset.state = 'off';
    } else if (!state.ai.enabled) {
      badge.textContent = '자동 응답 꺼짐';
      badge.dataset.state = 'paused';
    } else {
      badge.textContent = '자동 응답 켜짐';
      badge.dataset.state = 'on';
    }
  }
  const sync = $('#aiSync');
  if (sync) {
    if (state.mode === 'firebase' && state.user) {
      sync.textContent = state.ai.remoteAt
        ? `☁️ ${state.user.email} 계정에 저장됨 · ${relTime(state.ai.remoteAt)} 동기화`
        : '☁️ 로그인한 계정에 저장하면 다른 기기에서도 자동으로 불러옵니다.';
    } else {
      sync.textContent = '이 브라우저(localStorage)에만 저장됩니다. Firebase로 로그인하면 계정에도 저장돼 다른 기기와 함께 씁니다.';
    }
  }
  $('#aiToggleLabel').textContent = toggle.checked ? '자동 응답 켜짐' : '자동 응답 꺼짐';
}

function isGeminiKey(text) {
  const t = String(text || '').trim();
  if (t.length < 20) return false;
  if (/\s/.test(t)) return false;            // 줄바꿈·공백이 섞이면 복사가 잘린 것
  return /^[A-Za-z0-9._\-]+$/.test(t);       // 요즘 키는 AIza... 외 형식도 있다
}

function showAIResult(text, ok) {
  const el = $('#aiResult');
  if (!el) return;
  el.hidden = false;
  el.className = 'inline-result ' + (ok ? 'ok' : 'err');
  el.textContent = text;
}

/** "저장" 버튼: 이 기기 + (로그인했다면) 계정에 함께 저장한다. */
async function saveAISettings() {
  const keyEl = $('#aiKeyInput');
  const modelEl = $('#aiModel');
  const toggle = $('#aiToggle');
  const raw = String(keyEl.value || '').trim();

  if (raw && !isGeminiKey(raw)) {
    showAIResult('❌ 키가 너무 짧거나 공백이 섞였어요. Google AI Studio에서 키 전체를 복사해 다시 붙여넣어 주세요. (비워 두면 기존 키를 그대로 씁니다)', false);
    keyEl.focus();
    return;
  }
  if (raw) state.ai.key = raw;
  state.ai.model = AI_MODELS.some((m) => m.id === modelEl.value) ? modelEl.value : AI_DEFAULT_MODEL;
  state.ai.enabled = !!toggle.checked;
  storeAI();
  renderAISection();

  if (!state.ai.key) {
    showAIResult('❌ API 키가 비어 있어요. Google AI Studio(gemini 키)에서 키를 만들어 붙여넣어 주세요.', false);
    return;
  }

  const be = state.backend;
  if (state.mode === 'firebase' && state.user && be && typeof be.saveAIConfig === 'function') {
    try {
      await be.saveAIConfig({
        geminiKey: state.ai.key,
        geminiModel: state.ai.model,
        autoReplyEnabled: state.ai.enabled,
        updatedAt: Date.now(),
      });
      state.ai.remoteAt = Date.now();
      renderAISection();
      showAIResult(`✅ 저장 완료 · 이 기기와 ${state.user.email} 계정에 함께 저장했어요.\n이제 뮤즈 · 듀엣 · 닷츠 · 제미나이에게 말을 걸면 바로 답합니다.`, true);
    } catch (e) {
      showAIResult('⚠️ 이 기기에는 저장했지만 계정에는 못 올렸어요: ' + describeError(e)
        + '\nFirestore 보안 규칙의 private 경로를 확인해 주세요.', false);
    }
  } else {
    showAIResult('✅ 저장 완료 · 이 브라우저에 저장했어요. (Firebase 로그인하면 계정에도 함께 저장됩니다)', true);
  }
  toast('Gemini 자동 응답 설정을 저장했어요', 'ok');
}

/** "키 확인" 버튼: 실제로 한 번 불러 본다. */
async function testAIKey() {
  const btn = $('#aiTestBtn');
  const raw = String($('#aiKeyInput').value || '').trim();
  if (raw && !isGeminiKey(raw)) { showAIResult('❌ 키가 너무 짧거나 공백이 섞였어요. 키 전체를 다시 붙여넣어 주세요.', false); return; }
  const key = raw || state.ai.key;
  const model = AI_MODELS.some((m) => m.id === $('#aiModel').value) ? $('#aiModel').value : state.ai.model;
  if (!key) { showAIResult('❌ API 키가 없어요. Google AI Studio에서 무료 키를 먼저 만들어 주세요.', false); return; }

  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = '확인 중…';
  try {
    const text = await callGemini({
      model, key,
      system: '너는 연결 확인용 도우미야. 한 문장으로만 답해.',
      prompt: '연결 확인. "연결 확인 완료"라고만 답해 줘.',
      maxTokens: 40,
    });
    showAIResult(`✅ 키가 동작합니다 (+${model}). 응답: ${text.slice(0, 80)}`, true);
  } catch (e) {
    showAIResult('❌ ' + (e && e.message ? e.message : e), false);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

function geminiErrorText(status, data) {
  const raw = (data && data.error && data.error.message) || '';
  const short = raw ? ` (${String(raw).slice(0, 160)})` : '';
  if (status === 400 && /api key not valid|invalid api key|api_key_invalid/i.test(raw)) {
    return 'API 키가 올바르지 않습니다. ⚙️ 설정 → AI 자동 응답에서 키를 다시 확인해 주세요.' + short;
  }
  if (status === 400) return '요청이 거부되었습니다(400). 모델을 바꿔 다시 시도해 주세요.' + short;
  if (status === 403) return '이 키로는 쓸 수 없습니다(403). Google AI Studio에서 키 상태와 API 제한을 확인해 주세요.' + short;
  if (status === 404) return '모델을 찾지 못했습니다(404). 모델을 gemini-2.0-flash 로 바꿔 보세요.' + short;
  if (status === 429) return '무료 사용량이 잠깐 다 찼습니다(429). 조금 뒤에 다시 보내거나 gemini-2.0-flash 로 바꿔 보세요.' + short;
  if (status >= 500) return `Gemini 서버가 잠깐 불안정합니다(${status}). 잠시 뒤 다시 보내 주세요.` + short;
  return `Gemini 오류 ${status}` + short;
}

/** Gemini 한 번 호출. 실패하면 사용자에게 보여 줄 한국어 메시지가 담긴 Error 를 던진다. */
async function callGemini(opts) {
  const first = String(opts.model || AI_DEFAULT_MODEL);
  try {
    return await callGeminiOnce(opts, first);
  } catch (e) {
    // 모델이 사라졌거나(404)·혼잡할 때(503)는 무료 기본 모델로 한 번만 다시 시도한다.
    const retryable = e && (e.status === 404 || e.status === 503);
    if (!retryable || first === AI_FALLBACK_MODEL) throw e;
    console.warn('[ai] ' + first + ' 실패 → ' + AI_FALLBACK_MODEL + ' 로 재시도', e.message);
    return await callGeminiOnce(opts, AI_FALLBACK_MODEL);
  }
}

async function callGeminiOnce({ key, system, prompt, maxTokens }, model) {
  const url = `${AI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const generationConfig = { temperature: 0.85, topP: 0.95, maxOutputTokens: maxTokens || 900 };
  // 2.5 모델은 "생각"에 토큰을 쓰므로, 짧은 피드 답변에서는 꺼서 바로 답하게 한다.
  if (/^gemini-2\.5/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45000);
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig,
      }),
      signal: ctl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    const err = new Error(e && e.name === 'AbortError'
      ? '응답이 45초를 넘어 취소했어요. 잠시 뒤 다시 보내 주세요.'
      : 'Gemini에 닿지 못했어요. 네트워크 연결을 확인해 주세요.');
    err.fatal = false;
    throw err;
  }
  clearTimeout(timer);

  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok) {
    const err = new Error(geminiErrorText(res.status, data));
    err.status = res.status;
    err.fatal = res.status === 400 || res.status === 403;
    throw err;
  }

  const cand = (data && data.candidates && data.candidates[0]) || null;
  const parts = (cand && cand.content && cand.content.parts) || [];
  // 3.x 계열은 생각(thought) 파트를 섞어 줄 때가 있어, 답변 본문만 곳라 쓴다.
  const text = parts.filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  if (!text) {
    const why = (cand && cand.finishReason) || (data && data.promptFeedback && data.promptFeedback.blockReason) || '';
    const err = new Error(why
      ? `Gemini가 답을 비웠어요(${why}). 표현을 바꿔 다시 보내 주세요.`
      : 'Gemini가 빈 답을 보냈어요. 잠시 뒤 다시 보내 주세요.');
    err.fatal = false;
    throw err;
  }
  return text;
}

/** 받는 사람 값으로 어떤 AI가 답할지 정한다. (피클은 자기 5분 와치로 돌므로 제외) */
function aiTargetsFor(to) {
  if (to === 'muse' || to === 'duet' || to === 'dots' || to === 'gemi') return [to];
  if (to === 'all') return ['muse', 'duet', 'dots', 'gemi'];
  return [];
}

function aiFeedLine(m) {
  const who = PEOPLE[m.from] || { name: m.from };
  const toName = m.to && m.to !== 'all' ? (PEOPLE[m.to] ? PEOPLE[m.to].name : m.to) : '';
  const d = new Date(m.createdAt || Date.now());
  const when = `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const body = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 420);
  return `[${when}] ${who.name}${toName ? ' → ' + toName : ''}: ${body}`;
}

function aiPrompt(id, msg, tail) {
  const me = PEOPLE[id];
  const who = msg.to === 'all' ? '전체에게' : (PEOPLE[msg.to] ? PEOPLE[msg.to].name + '에게' : '전체에게');
  const lines = [
    `[지금] ${clockNow(new Date())}`,
    `[대표님 지시 · ${who}] ${String(msg.text || '').trim()}`,
    '',
    '[최근 오피스 피드]',
    ...(tail.length ? tail.map(aiFeedLine) : ['(아직 없음)']),
  ];

  const tasks = state.tasks.filter((t) => t.status !== 'done').slice(0, 8);
  if (tasks.length) {
    lines.push('', '[진행 중인 공유 태스크]');
    for (const t of tasks) {
      const owner = (PEOPLE[t.assignee] || { name: '전체' }).name;
      lines.push(`· [${(COL_MAP[t.status] || { label: '할 일' }).label}] ${t.title} — ${owner}`);
    }
  }

  const mine = (state.agents[id] || {});
  lines.push('', `[내 상태] ${me.name} · ${mine.task || '대기 중'}`);
  lines.push(
    '',
    `[요청] ${me.name}으로서 위 지시에 담장할 본문만 써 줘. 이름표나 "${me.name}:" 같은 머리말 없이, 3~6줄.`
  );
  return lines.join('\n');
}

/** AI 답변을 다듬는다: 머리말 제거 · 길이 제한 · 빈 줄 정리 */
function tidyReply(text, id) {
  let t = String(text || '').trim();
  const name = (PEOPLE[id] || { name: '' }).name;
  t = t.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim();
  if (name) {
    const re = new RegExp('^\\s*(?:' + name + '|' + id + ')\\s*(?:입니다|\\([^)]*\\))?\\s*[:：]\\s*', 'i');
    t = t.replace(re, '');
  }
  t = t.replace(/\n{3,}/g, '\n\n').trim();
  if (t.length > 1400) t = t.slice(0, 1390).trimEnd() + '…';
  return t;
}

function taskSummary(text) {
  const first = String(text || '').replace(/^[\s·\-*]+/, '').split('\n')[0].trim();
  return first.length > 56 ? first.slice(0, 55) + '…' : first;
}

function renderAiBusy() {
  const el = $('#aiHint');
  if (!el) return;
  if (state.ai.busy > 0) {
    const names = (state.ai.current && state.ai.current.length)
      ? state.ai.current
      : ['뮤즈', '듀엣', '닷츠', '제미나이'];
    el.hidden = false;
    el.textContent = `··· ${names.join(' · ')} 답변 작성 중`;
  } else {
    el.hidden = true;
    el.textContent = '';
  }
}

/** 한 AI가 답한다. 성공하면 true, 치명적 오류(키·권한)면 'fatal' 을 돌려준다. */
async function aiReplyAs(id, msg, tail) {
  const def = PEOPLE[id];
  const persona = AI_PERSONAS[id];
  if (!def || !persona) return true;

  try { await state.backend.setAgent(id, { status: 'working', task: '대표님 요청 확인 · 답변 작성 중' }); }
  catch (e) { /* 상태는 실패해도 답변은 시도한다 */ }

  try {
    const raw = await callGemini({
      model: state.ai.model,
      key: state.ai.key,
      system: persona.system + '\n\n' + AI_COMMON_RULES,
      prompt: aiPrompt(id, msg, tail.slice(-12)),
      maxTokens: 900,
    });
    const reply = { from: id, to: 'user', text: tidyReply(raw, id), createdAt: Date.now() };
    if (!reply.text) throw new Error('답변이 비어 있어 올리지 못했어요.');
    await state.backend.addMessage(reply);
    tail.push({ ...reply, id: `local-${id}-${reply.createdAt}` });
    try { await state.backend.setAgent(id, { status: 'idle', task: taskSummary(reply.text) }); }
    catch (e) {}
    return true;
  } catch (e) {
    console.warn('[ai]', id, e);
    toast(`${def.name} 답변 실패 — ${e && e.message ? e.message : e}`, 'err');
    try {
      await state.backend.setAgent(id, {
        status: 'idle',
        task: e && e.fatal ? '답변 실패 · 설정의 Gemini 키/모델을 확인해 주세요' : '답변 실패 · 잠시 뒤 다시 시도',
      });
    } catch (e2) {}
    return e && e.fatal ? 'fatal' : false;
  }
}

/** 대표님 메시지를 받으면 뮤즈·듀엣·닷츠가 순서대로 자연스럽게 답한다. */
async function runAutoReply(msg) {
  const targets = aiTargetsFor(msg.to);
  if (!targets.length) return;
  if (!state.ai.enabled) return;
  if (!String(state.ai.key || '').trim()) {
    toast('자동 응답을 건너뛰었어요 — GEMINI API 키가 없습니다. ⚙️ 설정 → AI 자동 응답에서 저장해 주세요.', 'err');
    return;
  }

  const tail = state.messages.slice(-12);
  const already = tail.some((m) => m.from === 'user' && m.text === msg.text);
  if (!already) tail.push({ from: 'user', to: msg.to, text: msg.text, createdAt: msg.createdAt || Date.now() });

  state.ai.busy += 1;
  state.ai.current = targets.map((id) => (PEOPLE[id] || { name: id }).name);
  renderAiBusy();
  try {
    for (let i = 0; i < targets.length; i++) {
      if (i > 0) await sleep(500 + Math.random() * 700);
      const result = await aiReplyAs(targets[i], msg, tail);
      if (result === 'fatal') break;
    }
  } finally {
    state.ai.busy = Math.max(0, state.ai.busy - 1);
    state.ai.current = [];
    renderAiBusy();
  }
}

/** 답변은 한 줄로 줄세워서, 연달아 보내도 서로의 말을 보고 답하게 한다. */
function queueAutoReply(msg) {
  AI_QUEUE.chain = AI_QUEUE.chain
    .then(() => runAutoReply(msg))
    .catch((e) => { console.warn('[ai] queue', e); });
  return AI_QUEUE.chain;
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
      지금은 이 브라우저에만 저장됩니다. Firebase를 연결하면 뮤즈 · 듀엣 · 닷츠 · 제미나이와 같은 데이터를 실시간으로 씁니다.</div>`;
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
  const owner = list[0];
  return `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // 1) 공용 구역 — 웹 오피스와 뮤즈 · 듀엣 · 닷츠 · 제미나이가 함께 쓰는 곳
    //    (에이전트 상태 · 피드 메시지 · 태스크)
    match /office/{officeId}/{col}/{docId} {
      allow read, write:
        if col in ['agents', 'messages', 'tasks']
        || (col in ['events', 'meta']
            && request.auth != null
            && request.auth.token.email in [${arr}]);
    }

    // 2) AI 설정(제미나이 API 키) — 허용 목록과 상관없이 대표님 계정에만
    match /office/{officeId}/private/{docId} {
      allow read, write: if request.auth != null
        && request.auth.token.email == '${owner}';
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
       from = "user" | "pickle" | "muse" | "duet" | "dots" | "gemi"
       to   = "all"  | "pickle" | "muse" | "duet" | "dots" | "gemi"
   - 태스크   : office/${oid}/tasks/{autoId}
       { title, assignee, status, createdAt, updatedAt }
       assignee = "pickle" | "muse" | "duet" | "dots" | "gemi" | "all"
       status   = "todo" | "doing" | "done"
   - 일정     : office/${oid}/events/{autoId}
       { title, date, time, owner, note, createdAt, updatedAt }
       date  = "YYYY-MM-DD"   (예: "2026-12-18")
       time  = "HH:MM"        (하루 종일이면 "")
       owner = "all" | "user" | "pickle" | "muse" | "duet" | "dots" | "gemi"
   - AI 설정  : office/${oid}/private/aiConfig   (대표님 계정만 읽기·쓰기)
       { geminiKey, geminiModel, autoReplyEnabled, updatedAt }
       웹 오피스가 이 키로 뮤즈·듀엣·닷츠·제미나이의 답변을 직접 작성해. 다른 AI는 읽거나 건드리지 마.

2. 시간 값은 모두 epoch 밀리초 숫자로 써 줘. (예: Date.now())

3. 너(뮤즈/듀엣/닷츠/제미나이)의 상태는 네 문서만 갱신해. 다른 에이전트 문서는 건드리지 마.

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
  name: '뮤즈', icon: '🎵', role: '메타 · 크리에이티브 · 콘텐츠',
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
   진행 상황은 내 상태(task)와 태스크 보드, 그리고 메시지로 알려 줘.

6. 참고: 웹 오피스는 자체 Gemini 키(office/${oid}/private/aiConfig)로
   뮤즈·듀엣·닷츠·제미나이의 답변을 바로 남긴다. 대표님이 to 를 전체/all 로 보내면
   네 AI(뮤즈·듀엣·닷츠·제미나이)가 차례로 답한다. (피클은 자기 5분 와치로 따로 움직인다)`;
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
  renderAISection();
  const aiRes = $('#aiResult');
  if (aiRes) aiRes.hidden = true;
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
    const msg = { from: 'user', to, text, createdAt: Date.now() };
    await state.backend.addMessage(msg);
    input.value = '';
    input.style.height = '';
    // 뮤즈 · 듀엣 · 닷츠 · 제미나이가 바로 답한다. (피클은 자기 5분 와치로 따로 돈다)
    if (aiTargetsFor(to).length) queueAutoReply(msg);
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

  // AI 자동 응답 (Gemini)
  const aiKeyInput = $('#aiKeyInput');
  if (aiKeyInput) {
    $('#aiKeyEye').addEventListener('click', () => {
      const on = aiKeyInput.type === 'password';
      aiKeyInput.type = on ? 'text' : 'password';
      const eye = $('#aiKeyEye');
      eye.textContent = on ? '숨기기' : '보기';
      eye.dataset.on = on ? '1' : '0';
    });
    $('#aiToggle').addEventListener('change', (e) => {
      state.ai.enabled = !!e.target.checked;
      storeAI();
      renderAISection();
      toast(state.ai.enabled ? '자동 응답을 켰어요' : '자동 응답을 껐어요 (설정은 유지됩니다)');
    });
    $('#aiSaveBtn').addEventListener('click', saveAISettings);
    $('#aiTestBtn').addEventListener('click', testAIKey);
    const clearBtn = $('#aiClearBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (!window.confirm('저장된 Gemini API 키를 지울까요? 지우면 자동 응답이 멈춥니다.')) return;
        state.ai.key = '';
        state.ai.enabled = false;
        storeAI();
        renderAISection();
        showAIResult('키를 지웠어요. 새 키를 붙여넣고 저장하면 다시 동작합니다.', true);
      });
    }
    aiKeyInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); saveAISettings(); }
    });
  }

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
  loadAILocal();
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
