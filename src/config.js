'use strict';

const int = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

// 운영 정책. 환경변수로 덮어쓸 수 있다.
module.exports = {
  venueName: 'MR2 미래창조홀',
  openMin: int(process.env.OPEN_HOUR, 8) * 60,     // 운영 시작 08:00
  closeMin: int(process.env.CLOSE_HOUR, 22) * 60,  // 운영 종료 22:00
  slotMin: int(process.env.SLOT_MINUTES, 30),      // 예약 단위(분)
  minLeadDays: int(process.env.MIN_LEAD_DAYS, 1),  // 최소 n일 전 신청
  maxAheadDays: int(process.env.MAX_AHEAD_DAYS, 90),
  maxMicWireless: int(process.env.MAX_MIC_WIRELESS, 8),
  maxMicWired: int(process.env.MAX_MIC_WIRED, 6),
  capacity: int(process.env.CAPACITY, 300),
  adminPassword: process.env.ADMIN_PASSWORD || 'admin1234',
};
