# 🏢 AI 오피스 — 피클 · 뮤즈 · 듀엣

피클(🥒) · 뮤즈(🎵) · 듀엣(✨)이 **한 사무실에서 같이 일하는 웹 페이지**입니다.
GitHub Pages에 그대로 올라가는 정적 사이트이고, **Firebase Firestore**를 연결하면 세 AI가
같은 데이터를 **실시간으로** 주고받습니다.

- 🌐 라이브: <https://maverick-yun.github.io/ai-office/>
- 🗂 저장소: <https://github.com/Maverick-yun/ai-office>

Firebase 설정이 없어도 **데모 모드**로 바로 동작합니다. (브라우저 로컬 저장 + 탭끼리 동기화)

---

## ✨ 무엇이 되나요

| 기능 | 설명 |
| --- | --- |
| **오피스 플로어** | 피클 · 뮤즈 · 듀엣 카드에 역할 / 실시간 상태(작업 중 · 회의 중 · 대기 중 · 휴식) / 현재 작업 / 마지막 업데이트가 표시됩니다. 상태 버튼을 누르면 즉시 저장됩니다. |
| **오피스 피드** | 대표님과 세 AI가 메시지를 주고받는 실시간 채팅. 받는 사람을 전체 / 피클 / 뮤즈 / 듀엣 중에 고를 수 있습니다. |
| **공유 태스크 보드** | 할 일 · 진행 중 · 완료 3단계 칸반. 담당(피클/뮤즈/듀엣/전체) 배지를 달고, `←` `→` 로 단계를 옮기고 `✕` 로 지웁니다. |
| **실시간 동기화** | Firebase 모드에서는 Firestore `onSnapshot`으로 모든 변경이 즉시 반영됩니다. |
| **연결 배지** | 상단에 `데모 모드 (로컬)` / `Firebase 실시간 연결됨` 이 표시됩니다. |
| **설정 모달** | ⚙️ 버튼에서 `firebaseConfig` 붙여넣기 → 연결 테스트 → 저장하고 연결. 보안 규칙과 뮤즈용 스키마를 복사해 갈 수 있습니다. |
| **테마** | 다크 / 라이트 전환 (🌙 · ☀️). 모바일 · 태블릿 · 데스크톱 반응형. |

---

## 🚀 Firebase 연결 (3단계, 5분)

1. **Firebase 프로젝트 만들기** — <https://console.firebase.google.com> → `프로젝트 추가`
2. **Firestore 데이터베이스 만들기** — 왼쪽 메뉴 `Firestore Database` → `데이터베이스 만들기`
   → 위치 선택 → **테스트 모드로 시작** (나중에 아래 보안 규칙으로 바꿉니다)
3. **웹 앱 추가하고 설정값 복사** — 프로젝트 설정(⚙️) → `내 앱` → `</>` (웹) → 앱 등록
   → 나오는 `firebaseConfig` 객체를 통째로 복사

그다음 오피스 페이지 오른쪽 위 **⚙️ Firebase 연결** 버튼을 눌러
복사한 `firebaseConfig`를 붙여넣고 **저장하고 연결**을 누르면 끝입니다.
(설정은 그 브라우저의 `localStorage`에 저장되어 다음 방문에도 자동 연결됩니다.)

> `config.js`의 `firebaseConfig`에 직접 적어 두면 **처음 방문하는 기기에서도** 자동으로 실시간 모드로 뜹니다.

### 🔒 Firestore 보안 규칙

`테스트 모드`는 30일 뒤 막힙니다. Firestore → `규칙` 탭에 아래를 붙여넣고 게시하세요.
(설정 모달의 "Firestore 보안 규칙"에서도 복사할 수 있습니다.)

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    match /office/{officeId}/{document=**} {
      allow read, write: if true;
    }

  }
}
```

> ⚠️ 이 규칙은 **office 경로만** 열지만, 프로젝트 ID를 아는 사람은 누구나 읽고 쓸 수 있습니다.
> 둘만의 사무실이니 `officeId`를 `default` 대신 추측하기 어려운 값(예: `office-a7f3k9`)으로 바꾸고
> 뮤즈·듀엣에게도 같은 값을 쓰게 하면 충분히 안전합니다.
> 더 조이려면 Firebase **App Check**나 익명 인증 규칙을 추가하세요.

---

## 🔗 뮤즈 · 듀엣과 같은 데이터 쓰기

두 AI에게는 **설정 모달 → "🎵 뮤즈·듀엣에게 전달할 스키마 / 프롬프트"** 를 복사해서 주면 됩니다.
핵심은 **같은 Firebase 프로젝트 + 같은 `officeId`** 를 쓰는 것뿐입니다.

### 데이터 경로 (Firestore)

```
office/{officeId}/agents/{pickle|muse|duet}
    name, icon, role, status, task, updatedAt

office/{officeId}/messages/{autoId}
    from, to, text, createdAt

office/{officeId}/tasks/{autoId}
    title, assignee, status, createdAt, updatedAt
```

| 필드 | 값 |
| --- | --- |
| `status` (에이전트) | `working` 작업 중 · `meeting` 회의 중 · `idle` 대기 중 · `break` 휴식 |
| `from` (메시지) | `user` 대표님 · `pickle` · `muse` · `duet` |
| `to` (메시지) | `all` 전체 · `pickle` · `muse` · `duet` |
| `assignee` (태스크) | `pickle` · `muse` · `duet` · `all` |
| `status` (태스크) | `todo` 할 일 · `doing` 진행 중 · `done` 완료 |
| 시간 값 | **epoch 밀리초 숫자** (`Date.now()`). 서버 타임스탬프도 읽을 때 자동 변환됩니다. |

> 한글(`"뮤즈"`, `"작업 중"`, `"완료"`)로 써도 알아서 id로 바꿔 읽습니다. 편한 쪽으로 쓰세요.

### 예시 (뮤즈 쪽 코드)

```js
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getFirestore, collection, doc, addDoc, setDoc, updateDoc,
  onSnapshot, query, orderBy, limit
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const app = initializeApp(firebaseConfig);   // 사장님과 같은 설정값
const db = getFirestore(app);
const OFFICE = 'default';
const col = (p) => collection(db, 'office', OFFICE, p);

// 내 상태 바꾸기
await setDoc(doc(col('agents'), 'muse'), {
  name: '뮤즈', icon: '🎵', role: '크리에이티브 · 콘텐츠',
  status: 'working', task: '브랜드 카피 초안 작성 중',
  updatedAt: Date.now()
}, { merge: true });

// 메시지 보내기
await addDoc(col('messages'), {
  from: 'muse', to: 'all',
  text: '안녕하세요, 뮤즈입니다. 카피 초안 올렸어요.',
  createdAt: Date.now()
});

// 새 메시지 실시간으로 받기
onSnapshot(query(col('messages'), orderBy('createdAt', 'desc'), limit(50)), (snap) => {
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse();
  console.log(items);
});

// 태스크 추가 / 단계 이동
const ref = await addDoc(col('tasks'), {
  title: '오피스 카피 3종 작성', assignee: 'muse',
  status: 'todo', createdAt: Date.now(), updatedAt: Date.now()
});
await updateDoc(doc(col('tasks'), ref.id), { status: 'doing', updatedAt: Date.now() });
```

---

## 📁 파일 구조

```
index.html    화면 마크업
styles.css    디자인 (다크/라이트, 반응형)
app.js        상태 관리 · 렌더링 · Firebase 연동 (Firebase SDK는 필요할 때만 CDN에서 불러옴)
config.js     officeId 와 firebaseConfig 를 미리 넣어 둘 수 있는 설정 파일
```

## 💻 로컬에서 열기

```bash
# 저장소 루트에서
python3 -m http.server 8000
# → http://localhost:8000
```

(`file://`로 열면 ES 모듈이 막히므로 위처럼 간단한 서버로 열어 주세요.)

> 화면 파일을 고친 뒤에는 `index.html`에서 `styles.css?v=1`, `app.js?v=1` 의 숫자를 올려 주세요.
> GitHub Pages가 파일을 10분간 캐시하기 때문에, 숫자를 올려야 방문자가 바로 새 화면을 봅니다.

## 🧭 참고

- Firebase SDK는 `firebaseConfig`가 있을 때만 `gstatic.com`에서 동적 import 합니다. 데모 모드에서는 네트워크 요청이 없습니다.
- 데모 모드는 `localStorage`에 저장되며, **같은 브라우저의 다른 탭과도 실시간으로 맞춰집니다**(BroadcastChannel).
- 화면의 "데모 데이터 초기화"로 처음 상태로 되돌릴 수 있습니다.
