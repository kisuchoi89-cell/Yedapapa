'use strict';

/** "HH:MM" → 자정 기준 분. 형식이 틀리면 null. "24:00"은 하루의 끝으로 허용. */
function toMinutes(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (mm > 59 || h > 24 || (h === 24 && mm !== 0)) return null;
  return h * 60 + mm;
}

/** 자정 기준 분 → "HH:MM" */
function toHHMM(min) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** 두 반열린 구간 [aStart, aEnd), [bStart, bEnd) 의 겹침 여부. 끝과 시작이 맞닿는 것은 겹침이 아니다. */
function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

/** 유효한 YYYY-MM-DD 인지 (존재하지 않는 날짜 2026-02-30 등은 거부) */
function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** 서버 현지 시각 기준 오늘(YYYY-MM-DD)에 n일을 더한 날짜 */
function todayPlus(days, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

module.exports = { toMinutes, toHHMM, overlaps, isValidDate, todayPlus };
