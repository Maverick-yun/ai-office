/* ============================================================
   AI 오피스 — 설정 파일
   ------------------------------------------------------------
   페이지 안의 ⚙️ Firebase 연결 버튼에서 붙여넣는 것이 가장 간편합니다.
   여기에 미리 적어 두면, 처음 방문하는 기기에서도 자동으로 실시간 모드로 뜹니다.

   firebaseConfig 예시:
   firebaseConfig: {
     apiKey: "AIzaSy...",
     authDomain: "my-office.firebaseapp.com",
     projectId: "my-office",
     storageBucket: "my-office.appspot.com",
     messagingSenderId: "1234567890",
     appId: "1:1234567890:web:abcdef123456"
   }
   ============================================================ */

window.AI_OFFICE_CONFIG = {
  // 뮤즈·듀엣과 반드시 같은 값을 씁니다. (Firestore 경로: office/{officeId}/...)
  officeId: 'default',

  // 로그인 잠금: 여기 적은 Google 계정만 오피스를 열 수 있습니다.
  // (예: ['dolmeng21@gmail.com']) 비워 두면 잠금이 꺼집니다.
  allowedEmails: ['dolmeng21@gmail.com'],

  // null 이면 데모 모드(로컬)로 시작합니다.
  firebaseConfig: {
    apiKey: "AIzaSyCwIMbpetxRzkoPfkhAmzAMFY6a4m6J-a4",
    authDomain: "pickle-ai-office-4f0b9.firebaseapp.com",
    projectId: "pickle-ai-office-4f0b9",
    storageBucket: "pickle-ai-office-4f0b9.firebasestorage.app",
    messagingSenderId: "401034770609",
    appId: "1:401034770609:web:61b3ebb3d7cb04a46d0a90",
  },
};
