/* 미리보기 전용: 서버 대신 브라우저 안에서 API를 흉내 낸다. 데이터는 이 기기에만 저장된다. */
(function () {
  const CFG = { open: 8 * 60, close: 22 * 60, slot: 30, lead: 1, ahead: 90, micW: 8, micR: 6, cap: 300 };
  const MODES = { offline: '오프라인', online: '온라인', hybrid: '온·오프라인 병행' };
  const STATUS = { pending: '승인대기', approved: '승인', rejected: '반려', cancelled: '취소' };
  const KEY = 'mr2-preview-v1';
  const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  const now = () => { const d = new Date(); return `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

  function seed() {
    const ex = (id, day, s, e, title, dept, name, status) => ({
      id, title: `[예시] ${title}`, date: plus(day), s, e, department: dept, manager: name, phone: '01000000000',
      email: '', attendees: 120, micWireless: 2, micWired: 1, mode: 'hybrid', recording: true, projector: true,
      notes: '', adminMemo: null, status, password: '0000', createdAt: now(),
    });
    return [
      ex(1, 2, 600, 720, '신입사원 오리엔테이션', '인사팀', '김민수', 'approved'),
      ex(2, 2, 840, 960, '분기 실적 보고회', '경영기획팀', '이서연', 'pending'),
      ex(3, 5, 540, 1080, '기술 세미나', '연구소', '박지훈', 'approved'),
      ex(4, 9, 780, 900, '안전교육', '총무팀', '최유진', 'approved'),
    ];
  }
  let mem = null;
  function load() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY)); } catch { mem = null; }
    if (!Array.isArray(mem)) mem = seed();
    return mem;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* 저장 불가 시 메모리만 사용 */ } }

  const mask = (n) => (n.length <= 1 ? n : n[0] + '*'.repeat(n.length - 2) + (n.length > 2 ? n.slice(-1) : '*'));
  const pub = (r) => ({ id: r.id, title: r.title, date: r.date, start: toHHMM(r.s), end: toHHMM(r.e), department: r.department,
    manager: mask(r.manager), status: r.status, statusLabel: STATUS[r.status] });
  const priv = (r) => ({ ...pub(r), manager: r.manager, phone: r.phone, email: r.email, attendees: r.attendees,
    micWireless: r.micWireless, micWired: r.micWired, mode: r.mode, modeLabel: MODES[r.mode], recording: r.recording,
    projector: r.projector, notes: r.notes, adminMemo: r.adminMemo, createdAt: r.createdAt });
  const active = (r) => r.status === 'pending' || r.status === 'approved';
  const conflicts = (date, s, e) => load().filter((r) => active(r) && r.date === date && r.s < e && r.e > s).sort((a, b) => a.s - b.s);
  const fail = (status, error, extra = {}) => { const err = new Error(error); err.status = status; err.data = { error, ...extra }; throw err; };
  const digits = (s) => String(s || '').replace(/\D/g, '');

  window.api = async function (url, { method = 'GET', body } = {}) {
    await new Promise((r) => setTimeout(r, 60));
    const u = new URL(url, 'https://x');
    const q = Object.fromEntries(u.searchParams);
    const p = u.pathname;
    if (p === '/api/config') {
      return { venueName: 'MR2 미래창조홀', open: toHHMM(CFG.open), close: toHHMM(CFG.close), slotMinutes: CFG.slot,
        minDate: plus(CFG.lead), maxDate: plus(CFG.ahead), maxMicWireless: CFG.micW, maxMicWired: CFG.micR, capacity: CFG.cap, modes: MODES };
    }
    if (p === '/api/reservations' && method === 'GET') {
      const rows = load().filter(active).filter((r) => (q.date ? r.date === q.date : r.date.startsWith(q.month)));
      return rows.sort((a, b) => (a.date + pad(a.s)).localeCompare(b.date + pad(b.s))).map(pub);
    }
    if (p === '/api/availability') {
      const c = conflicts(q.date, toMin(q.start), toMin(q.end)).map(pub);
      return { available: c.length === 0, conflicts: c };
    }
    if (p === '/api/reservations' && method === 'POST') {
      const s = toMin(body.start); const e = toMin(body.end);
      if (!body.title.trim()) fail(400, '회의/행사 제목을 입력해 주세요.');
      if (body.date < plus(CFG.lead) || body.date > plus(CFG.ahead)) fail(400, '신청 가능한 일자가 아닙니다.');
      if (s >= e) fail(400, '종료 시간은 시작 시간보다 늦어야 합니다.');
      const d = digits(body.managerPhone);
      if (d.length < 9 || d.length > 11) fail(400, '담당자 연락처를 정확히 입력해 주세요.');
      if (String(body.password).length < 4) fail(400, '조회/취소용 비밀번호를 4자 이상 입력해 주세요.');
      const c = conflicts(body.date, s, e);
      if (c.length) fail(409, '선택한 시간대에 이미 예약이 있습니다. 다른 시간을 선택해 주세요.', { conflicts: c.map(pub) });
      const rows = load();
      const r = { id: Math.max(0, ...rows.map((x) => x.id)) + 1, title: body.title.trim(), date: body.date, s, e,
        department: body.department.trim(), manager: body.managerName.trim(), phone: d, email: body.managerEmail.trim(),
        attendees: body.attendees ? Number(body.attendees) : null, micWireless: body.micWireless, micWired: body.micWired,
        mode: body.mode, recording: !!body.recording, projector: !!body.projector, notes: body.notes.trim() || null,
        adminMemo: null, status: 'pending', password: String(body.password), createdAt: now() };
      rows.push(r); save();
      return priv(r);
    }
    if (p === '/api/reservations/lookup') {
      const d = digits(body.phone);
      return load().filter((r) => r.phone === d && r.password === body.password).map(priv);
    }
    const m = /^\/api\/reservations\/(\d+)\/cancel$/.exec(p);
    if (m) {
      const r = load().find((x) => x.id === Number(m[1]));
      if (!r || r.password !== body.password) fail(403, '예약 정보 또는 비밀번호가 일치하지 않습니다.');
      if (!active(r)) fail(400, '이미 처리가 끝난 예약입니다.');
      r.status = 'cancelled'; save();
      return priv(r);
    }
    fail(404, '요청한 API가 없습니다.');
  };
})();
