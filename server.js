'use strict';

console.log('서버를 시작하는 중입니다...');

const { createApp } = require('./src/app');

const PORT = Number(process.env.PORT) || 3000;
const app = createApp();
console.log('데이터베이스 준비 완료');

const server = app.listen(PORT, () => {
  console.log(`MR2 미래창조홀 예약 시스템: http://localhost:${PORT}`);
  console.log('이 창을 닫으면 사이트가 꺼집니다.');
  if (!process.env.ADMIN_PASSWORD) console.warn('경고: ADMIN_PASSWORD 환경변수가 없어 기본 관리자 비밀번호(admin1234)를 사용합니다.');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`${PORT}번 포트를 이미 다른 프로그램이 쓰고 있습니다. 이미 켜 둔 서버 창이 있다면 닫고 다시 실행하세요.`);
  } else {
    console.error('서버를 시작하지 못했습니다:', err.message);
  }
  process.exit(1);
});
