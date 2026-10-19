/* 관리자 페이지: 승인/반려/취소, 필터, CSV */
const KEY = 'mr2-admin-pw';
let rows = [];

const getPw = () => { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } };
const setPw = (v) => { try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch { /* 무시 */ } };
const adminApi = (url, opts = {}) => api(url, { ...opts, headers: { 'x-admin-password': getPw() } });

function showAdmin(on) {
  $('#login-card').style.display = on ? 'none' : '';
  $('#admin-area').style.display = on ? '' : 'none';
  $('#logout').style.display = on ? '' : 'none';
}

async function load() {
  const p = new URLSearchParams();
  if ($('#q-status').value) p.set('status', $('#q-status').value);
  if ($('#q-from').value) p.set('from', $('#q-from').value);
  if ($('#q-to').value) p.set('to', $('#q-to').value);
  try {
    rows = await adminApi(`/api/admin/reservations?${p}`);
    showAdmin(true);
    render();
    loadStats();
  } catch (err) {
    if (err.status === 401) { setPw(''); showAdmin(false); }
    toast(err.message, true);
  }
}

async function loadStats() {
  const all = await adminApi('/api/admin/reservations');
  const today = ymd(new Date());
  const n = (fn) => all.filter(fn).length;
  $('#stats').innerHTML = [
    ['⏳', n((r) => r.status === 'pending'), '승인대기'],
    ['✅', n((r) => r.status === 'approved' && r.date >= today), '승인된 예정 행사'],
    ['📅', n((r) => r.date === today && ['pending', 'approved'].includes(r.status)), '오늘 예약'],
    ['🎬', n((r) => r.recording && r.date >= today && ['pending', 'approved'].includes(r.status)), '녹화 예정'],
  ].map(([i, v, l]) => `<div class="spec"><div class="icon">${i}</div><b>${v}건</b><span>${l}</span></div>`).join('');
}

function render() {
  $('#rows').innerHTML = rows.length
    ? rows.map((r) => {
      const support = [
        r.micWireless || r.micWired ? `🎙️ 무선${r.micWireless}/유선${r.micWired}` : '',
        r.modeLabel,
        r.recording ? '🎬 녹화' : '',
        r.projector ? '📽️ 화면' : '',
      ].filter(Boolean).join('<br>');
      const act = (s, label, cls) => `<button class="btn btn-sm ${cls}" data-act="${s}" data-id="${r.id}">${label}</button>`;
      return `<tr>
        <td>#${r.id}</td>
        <td>${badge(r)}</td>
        <td style="white-space:nowrap">${fmtDate(r.date)}<br><b>${r.start}~${r.end}</b></td>
        <td><a href="#" data-detail="${r.id}">${esc(r.title)}</a>${r.notes ? '<br><small style="color:var(--muted)">💬 문의사항 있음</small>' : ''}</td>
        <td>${esc(r.department)}<br>${esc(r.manager)} · ${esc(formatPhone(r.phone))}</td>
        <td style="font-size:13px">${support}</td>
        <td><div class="actions">
          ${r.status !== 'approved' ? act('approved', '승인', 'btn-primary') : ''}
          ${r.status === 'pending' ? act('rejected', '반려', 'btn-outline') : ''}
          ${['pending', 'approved'].includes(r.status) ? act('cancelled', '취소', 'btn-danger') : ''}
        </div></td></tr>`;
    }).join('')
    : '<tr><td colspan="7" class="empty-msg">해당 조건의 예약이 없습니다.</td></tr>';
}

$('#login-form').addEventListener('submit', (e) => {
  e.preventDefault();
  setPw($('#a-pw').value);
  load();
});
$('#logout').addEventListener('click', () => { setPw(''); showAdmin(false); });
$('#q-search').addEventListener('click', load);
$('#q-status').addEventListener('change', load);

$('#q-csv').addEventListener('click', async () => {
  const res = await fetch('/api/admin/export.csv', { headers: { 'x-admin-password': getPw() } });
  if (!res.ok) return toast('다운로드 실패', true);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: `mr2-reservations-${ymd(new Date())}.csv` });
  a.click();
  URL.revokeObjectURL(url);
});

$('#rows').addEventListener('click', (e) => {
  const d = e.target.closest('[data-detail]');
  if (d) {
    e.preventDefault();
    const r = rows.find((x) => x.id === Number(d.dataset.detail));
    openModal(`<h3>#${r.id} ${esc(r.title)} ${badge(r)}</h3><div class="result-card">${detailList(r)}</div>
      <div class="actions"><button class="btn btn-outline" data-close>닫기</button></div>`);
    return;
  }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const labels = { approved: '승인', rejected: '반려', cancelled: '취소' };
  openModal(`<h3>#${b.dataset.id} 예약을 ${labels[b.dataset.act]} 처리합니다</h3>
    <div class="field"><label for="memo">관리자 메모 (신청자 조회 화면에 표시)</label>
    <textarea id="memo" placeholder="예) 리허설 13:30 방송실 방문 요망 / 반려 사유"></textarea></div>
    <div class="actions"><button class="btn btn-outline" data-close>닫기</button>
    <button class="btn btn-primary" id="do-act" data-id="${b.dataset.id}" data-act="${b.dataset.act}">${labels[b.dataset.act]}</button></div>`);
});

document.addEventListener('click', async (e) => {
  if (e.target.id !== 'do-act') return;
  const memo = $('#memo').value.trim();
  try {
    await adminApi(`/api/admin/reservations/${e.target.dataset.id}`, {
      method: 'PATCH',
      body: { status: e.target.dataset.act, ...(memo ? { adminMemo: memo } : {}) },
    });
    closeModal();
    toast('처리되었습니다.');
    load();
  } catch (err) {
    toast(err.message, true);
  }
});

if (getPw()) load();
