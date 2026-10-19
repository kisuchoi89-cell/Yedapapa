/* 공통 유틸 (사용자 페이지·관리자 페이지 공용) */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(url, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `요청 실패 (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

let toastTimer;
function toast(msg, isError = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('error', isError);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

function openModal(html) {
  $('#modal-body').innerHTML = html;
  $('#modal').classList.add('show');
}
function closeModal() {
  $('#modal').classList.remove('show');
}
document.addEventListener('click', (e) => {
  if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal();
});

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
function fmtDate(s) {
  const d = new Date(`${s}T00:00:00`);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} (${WEEK[d.getDay()]})`;
}
function formatPhone(s) {
  const d = String(s || '').replace(/\D/g, '');
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return d.startsWith('02') ? `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return s;
}
const badge = (r) => `<span class="badge ${esc(r.status)}">${esc(r.statusLabel)}</span>`;

/** 예약 상세 정의 목록 (조회·관리자 화면 공용) */
function detailList(r) {
  const mics = [r.micWireless ? `무선 ${r.micWireless}개` : '', r.micWired ? `유선 ${r.micWired}개` : ''].filter(Boolean).join(', ') || '없음';
  const extra = [r.recording ? '녹화' : '', r.projector ? '빔프로젝터/화면송출' : ''].filter(Boolean).join(', ') || '없음';
  return `<dl>
    <dt>일시</dt><dd>${fmtDate(r.date)} ${esc(r.start)} ~ ${esc(r.end)}</dd>
    <dt>소속 / 담당자</dt><dd>${esc(r.department)} / ${esc(r.manager)}</dd>
    <dt>연락처</dt><dd>${esc(formatPhone(r.phone))}${r.email ? ` · ${esc(r.email)}` : ''}</dd>
    <dt>참석 인원</dt><dd>${r.attendees ? `${esc(r.attendees)}명` : '-'}</dd>
    <dt>마이크</dt><dd>${esc(mics)}</dd>
    <dt>진행 방식</dt><dd>${esc(r.modeLabel)}</dd>
    <dt>추가 지원</dt><dd>${esc(extra)}</dd>
    <dt>기타 문의</dt><dd style="white-space: pre-wrap">${esc(r.notes || '-')}</dd>
    ${r.adminMemo ? `<dt>관리자 메모</dt><dd style="white-space: pre-wrap">${esc(r.adminMemo)}</dd>` : ''}
    <dt>신청일시</dt><dd>${esc(r.createdAt)}</dd>
  </dl>`;
}
