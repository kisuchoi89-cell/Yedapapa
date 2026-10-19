/* 사용자 페이지: 탭 · 달력 · 시간대 현황 · 신청서 · 예약조회 */
const state = {
  cfg: null,
  month: null,        // 달력에 표시 중인 달의 1일 (Date)
  monthData: [],      // 해당 월의 공개 예약 목록
  selected: null,     // 선택 날짜 YYYY-MM-DD
  dayData: [],
  pickAnchor: null,   // 타임라인에서 첫 클릭한 슬롯(분)
};

// ---------- 탭 ----------
function showTab(name) {
  $$('.panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${name}`));
  $$('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
  window.scrollTo({ top: 0 });
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab]');
  if (t) { e.preventDefault(); showTab(t.dataset.tab); }
});

// ---------- 초기화 ----------
async function init() {
  state.cfg = await api('/api/config');
  const c = state.cfg;
  $('#spec-capacity').textContent = `${c.capacity}석`;
  $('#spec-mic').textContent = `무선 ${c.maxMicWireless} · 유선 ${c.maxMicWired}`;
  $('#info-hours').textContent = `평일·주말 ${c.open} ~ ${c.close} (${c.slotMinutes}분 단위 예약)`;
  $('#help-micw').textContent = `최대 ${c.maxMicWireless}개`;
  $('#help-micr').textContent = `최대 ${c.maxMicWired}개`;
  $('#f-micw').max = c.maxMicWireless;
  $('#f-micr').max = c.maxMicWired;
  $('#f-attendees').max = c.capacity;
  $('#f-date').min = c.minDate;
  $('#f-date').max = c.maxDate;
  fillTimeSelects();

  const first = new Date(`${c.minDate}T00:00:00`);
  state.month = new Date(first.getFullYear(), first.getMonth(), 1);
  await loadMonth();
  await selectDate(c.minDate);

  const hash = location.hash.slice(1);
  if (['home', 'reserve', 'lookup'].includes(hash)) showTab(hash);
}

function fillTimeSelects() {
  const { open, close, slotMinutes } = state.cfg;
  const o = toMin(open);
  const c = toMin(close);
  const startOpts = [];
  const endOpts = [];
  for (let m = o; m < c; m += slotMinutes) startOpts.push(`<option value="${toHHMM(m)}">${toHHMM(m)}</option>`);
  for (let m = o + slotMinutes; m <= c; m += slotMinutes) endOpts.push(`<option value="${toHHMM(m)}">${toHHMM(m)}</option>`);
  $('#f-start').innerHTML = `<option value="">선택</option>${startOpts.join('')}`;
  $('#f-end').innerHTML = `<option value="">선택</option>${endOpts.join('')}`;
}

// ---------- 달력 ----------
async function loadMonth() {
  const m = state.month;
  state.monthData = await api(`/api/reservations?month=${m.getFullYear()}-${pad(m.getMonth() + 1)}`);
  renderCalendar();
}

function renderCalendar() {
  const m = state.month;
  const { minDate, maxDate } = state.cfg;
  $('#cal-title').textContent = `${m.getFullYear()}년 ${m.getMonth() + 1}월`;

  const counts = {};
  state.monthData.forEach((r) => { counts[r.date] = (counts[r.date] || 0) + 1; });

  const today = ymd(new Date());
  const firstDow = m.getDay();
  const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const cells = WEEK.map((w) => `<div class="dow">${w}</div>`);
  for (let i = 0; i < firstDow; i++) cells.push('<div class="day empty"></div>');
  for (let d = 1; d <= days; d++) {
    const date = `${m.getFullYear()}-${pad(m.getMonth() + 1)}-${pad(d)}`;
    const dow = (firstDow + d - 1) % 7;
    const cls = ['day', dow === 0 ? 'sun' : '', dow === 6 ? 'sat' : '', date === today ? 'today' : '', date === state.selected ? 'selected' : ''];
    const disabled = date < minDate || date > maxDate;
    cells.push(`<button type="button" class="${cls.join(' ')}" data-date="${date}" ${disabled ? 'disabled' : ''}>
      ${d}${counts[date] ? `<span class="cnt">${counts[date]}건</span>` : ''}</button>`);
  }
  $('#calendar').innerHTML = cells.join('');

  const prevLast = new Date(m.getFullYear(), m.getMonth(), 0);
  const nextFirst = new Date(m.getFullYear(), m.getMonth() + 1, 1);
  $('#cal-prev').disabled = ymd(prevLast) < minDate;
  $('#cal-next').disabled = ymd(nextFirst) > maxDate;
}

$('#calendar').addEventListener('click', (e) => {
  const b = e.target.closest('.day[data-date]');
  if (b && !b.disabled) selectDate(b.dataset.date);
});
$('#cal-prev').addEventListener('click', () => { state.month.setMonth(state.month.getMonth() - 1); loadMonth(); });
$('#cal-next').addEventListener('click', () => { state.month.setMonth(state.month.getMonth() + 1); loadMonth(); });

// ---------- 날짜 선택 / 타임라인 ----------
async function selectDate(date, { keepTimes = false } = {}) {
  state.selected = date;
  state.pickAnchor = null;
  $('#f-date').value = date;
  const d = new Date(`${date}T00:00:00`);
  if (d.getFullYear() !== state.month.getFullYear() || d.getMonth() !== state.month.getMonth()) {
    state.month = new Date(d.getFullYear(), d.getMonth(), 1);
    await loadMonth();
  } else {
    renderCalendar();
  }
  state.dayData = await api(`/api/reservations?date=${date}`);
  if (!keepTimes) { $('#f-start').value = ''; $('#f-end').value = ''; }
  renderDay();
  checkAvailability();
}

function renderDay() {
  $('#day-title').textContent = `${fmtDate(state.selected)} 현황`;
  $('#day-list').innerHTML = state.dayData.length
    ? state.dayData.map((r) => `<li><span><span class="time">${r.start}~${r.end}</span> ${esc(r.title)}
        <small style="color: var(--muted)">(${esc(r.department)})</small></span>${badge(r)}</li>`).join('')
    : '<li class="empty-msg" style="display:block">예약이 없습니다. 원하는 시간을 자유롭게 선택하세요.</li>';
  renderTimeline();
}

function renderTimeline() {
  const { open, close, slotMinutes } = state.cfg;
  const s = $('#f-start').value ? toMin($('#f-start').value) : null;
  const e = $('#f-end').value ? toMin($('#f-end').value) : null;
  const rows = [];
  for (let m = toMin(open); m < toMin(close); m += slotMinutes) {
    const r = state.dayData.find((x) => toMin(x.start) <= m && toMin(x.end) > m);
    const isPick = s !== null && e !== null && m >= s && m < e;
    const isAnchor = state.pickAnchor === m;
    let cls = 'slot free';
    let label = '';
    if (r) {
      cls = `slot busy ${r.status}`;
      if (toMin(r.start) === m) label = `${esc(r.title)} · ${r.statusLabel}`;
    } else if (isPick || isAnchor) {
      cls = 'slot pick';
      if (m === s || isAnchor) label = '선택한 시간';
    }
    rows.push(`<div class="tl-row ${m % 60 ? 'half' : ''}">
      <div class="t">${m % 60 ? '' : toHHMM(m)}</div>
      <div class="${cls}" data-min="${m}">${label}</div></div>`);
  }
  $('#timeline').innerHTML = rows.join('');
}

function rangeIsFree(start, end) {
  return !state.dayData.some((r) => toMin(r.start) < end && toMin(r.end) > start);
}

$('#timeline').addEventListener('click', (e) => {
  const el = e.target.closest('.slot');
  if (!el || el.classList.contains('busy')) return;
  const m = Number(el.dataset.min);
  const step = state.cfg.slotMinutes;
  if (state.pickAnchor === null) {
    state.pickAnchor = m;
    $('#f-start').value = toHHMM(m);
    $('#f-end').value = toHHMM(m + step);
  } else {
    const a = Math.min(state.pickAnchor, m);
    const b = Math.max(state.pickAnchor, m) + step;
    if (!rangeIsFree(a, b)) {
      toast('선택한 구간 사이에 다른 예약이 있습니다.', true);
      state.pickAnchor = m;
      $('#f-start').value = toHHMM(m);
      $('#f-end').value = toHHMM(m + step);
    } else {
      $('#f-start').value = toHHMM(a);
      $('#f-end').value = toHHMM(b);
      state.pickAnchor = null;
    }
  }
  renderTimeline();
  checkAvailability();
});

// ---------- 중복 확인 ----------
let availSeq = 0;
async function checkAvailability() {
  const box = $('#avail');
  const date = $('#f-date').value;
  const start = $('#f-start').value;
  const end = $('#f-end').value;
  box.className = 'avail';
  if (!date || !start || !end) return;
  if (start >= end) {
    box.className = 'avail show no';
    box.textContent = '종료 시간은 시작 시간보다 늦어야 합니다.';
    return;
  }
  const seq = ++availSeq;
  try {
    const r = await api(`/api/availability?date=${date}&start=${start}&end=${end}`);
    if (seq !== availSeq) return;
    if (r.available) {
      box.className = 'avail show ok';
      box.textContent = `✔ ${fmtDate(date)} ${start} ~ ${end} 예약 가능합니다.`;
    } else {
      box.className = 'avail show no';
      box.innerHTML = `✖ 선택한 시간이 기존 예약과 겹칩니다: ${r.conflicts
        .map((c) => `<b>${c.start}~${c.end}</b> ${esc(c.title)}`).join(', ')}`;
    }
  } catch (err) {
    box.className = 'avail show no';
    box.textContent = err.message;
  }
}

$('#f-date').addEventListener('change', (e) => {
  const v = e.target.value;
  if (v && v >= state.cfg.minDate && v <= state.cfg.maxDate) selectDate(v, { keepTimes: true });
  else if (v) toast(`${state.cfg.minDate} ~ ${state.cfg.maxDate} 사이의 날짜를 선택해 주세요.`, true);
});
['#f-start', '#f-end'].forEach((id) => $(id).addEventListener('change', () => {
  state.pickAnchor = null;
  if (id === '#f-start' && $('#f-start').value && (!$('#f-end').value || $('#f-end').value <= $('#f-start').value)) {
    $('#f-end').value = toHHMM(toMin($('#f-start').value) + state.cfg.slotMinutes);
  }
  renderTimeline();
  checkAvailability();
}));

// 마이크 수량 스테퍼
$$('.stepper').forEach((st) => {
  const input = $(`#${st.dataset.for}`);
  st.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-d]');
    if (!b) return;
    const v = Math.min(Number(input.max), Math.max(0, (Number(input.value) || 0) + Number(b.dataset.d)));
    input.value = v;
  });
});
$('#f-phone').addEventListener('blur', (e) => { e.target.value = formatPhone(e.target.value); });
$('#l-phone').addEventListener('blur', (e) => { e.target.value = formatPhone(e.target.value); });

// ---------- 신청서 제출 ----------
$('#reserve-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const required = [['#f-title', '회의/행사 제목'], ['#f-date', '일자'], ['#f-start', '시작 시간'], ['#f-end', '종료 시간'],
    ['#f-dept', '소속(부서)'], ['#f-name', '담당자 성명'], ['#f-phone', '연락처'], ['#f-pw', '비밀번호']];
  for (const [id, label] of required) {
    if (!$(id).value.trim()) { toast(`${label}을(를) 입력해 주세요.`, true); $(id).focus(); return; }
  }
  if ($('#f-pw').value !== $('#f-pw2').value) { toast('비밀번호 확인이 일치하지 않습니다.', true); $('#f-pw2').focus(); return; }
  if (!$('#f-agree').checked) { toast('개인정보 수집·이용에 동의해 주세요.', true); return; }

  const body = {
    title: f.title.value,
    date: f.date.value,
    start: f.start.value,
    end: f.end.value,
    attendees: f.attendees.value,
    department: f.department.value,
    managerName: f.managerName.value,
    managerPhone: f.managerPhone.value,
    managerEmail: f.managerEmail.value,
    micWireless: Number(f.micWireless.value) || 0,
    micWired: Number(f.micWired.value) || 0,
    mode: f.mode.value,
    recording: f.recording.checked,
    projector: f.projector.checked,
    notes: f.notes.value,
    password: f.password.value,
  };

  const btn = $('#submit-btn');
  btn.disabled = true;
  try {
    const r = await api('/api/reservations', { method: 'POST', body });
    openModal(`<h3>✅ 예약 신청이 접수되었습니다</h3>
      <p>관리자 승인 후 예약이 확정됩니다. 신청 번호 <b>#${r.id}</b></p>
      <div class="result-card"><div class="top"><b>${esc(r.title)}</b>${badge(r)}</div>${detailList(r)}</div>
      <p class="help" style="font-size: 13px; color: var(--muted)">예약조회 탭에서 연락처와 비밀번호로 조회·취소할 수 있습니다.</p>
      <div class="actions"><button class="btn btn-primary" data-close>확인</button></div>`);
    const date = body.date;
    f.reset();
    $('#f-micw').value = 0;
    $('#f-micr').value = 0;
    await selectDate(date);
  } catch (err) {
    toast(err.message, true);
    if (err.status === 409) { state.dayData = await api(`/api/reservations?date=${body.date}`); renderDay(); checkAvailability(); }
  } finally {
    btn.disabled = false;
  }
});

// ---------- 예약 조회 / 취소 ----------
let lastLookup = null;
async function doLookup() {
  const out = $('#lookup-result');
  try {
    const list = await api('/api/reservations/lookup', { method: 'POST', body: lastLookup });
    out.innerHTML = list.length
      ? list.map((r) => `<div class="card result-card">
          <div class="top"><b>#${r.id} ${esc(r.title)}</b>${badge(r)}</div>
          ${detailList(r)}
          ${['pending', 'approved'].includes(r.status)
            ? `<div style="text-align:right; margin-top: 12px"><button class="btn btn-danger btn-sm" data-cancel="${r.id}">예약 취소</button></div>` : ''}
        </div>`).join('')
      : '<div class="card empty-msg">일치하는 예약이 없습니다. 연락처와 비밀번호를 확인해 주세요.</div>';
  } catch (err) {
    toast(err.message, true);
  }
}
$('#lookup-form').addEventListener('submit', (e) => {
  e.preventDefault();
  lastLookup = { phone: $('#l-phone').value, password: $('#l-pw').value };
  if (!lastLookup.phone || !lastLookup.password) return toast('연락처와 비밀번호를 입력해 주세요.', true);
  doLookup();
});
$('#lookup-result').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cancel]');
  if (!b) return;
  openModal(`<h3>예약을 취소하시겠습니까?</h3><p>취소한 예약은 되돌릴 수 없습니다.</p>
    <div class="actions"><button class="btn btn-outline" data-close>닫기</button>
    <button class="btn btn-danger" id="confirm-cancel" data-id="${b.dataset.cancel}">취소하기</button></div>`);
});
document.addEventListener('click', async (e) => {
  if (e.target.id !== 'confirm-cancel') return;
  try {
    await api(`/api/reservations/${e.target.dataset.id}/cancel`, { method: 'POST', body: { password: lastLookup.password } });
    closeModal();
    toast('예약이 취소되었습니다.');
    doLookup();
    if (state.selected) selectDate(state.selected);
  } catch (err) {
    toast(err.message, true);
  }
});

init().catch((err) => toast(`초기화 실패: ${err.message}`, true));
