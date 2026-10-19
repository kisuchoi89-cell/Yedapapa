'use strict';

const { createApp } = require('./src/app');

const PORT = Number(process.env.PORT) || 3000;
const app = createApp();

app.listen(PORT, () => {
  console.log(`MR2 미래창조홀 예약 시스템: http://localhost:${PORT}`);
  if (!process.env.ADMIN_PASSWORD) console.warn('경고: ADMIN_PASSWORD 환경변수가 없어 기본 관리자 비밀번호(admin1234)를 사용합니다.');
});
