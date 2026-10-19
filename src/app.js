'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const defaultConfig = require('./config');
const { openDatabase } = require('./db');
const { toMinutes, toHHMM, isValidDate, todayPlus } = require('./time');

const MODES = { offline: '오프라인', online: '온라인', hybrid: '온·오프라인 병행' };
const STATUS = { pending: '승인대기', approved: '승인', rejected: '반려', cancelled: '취소' };
const ACTIVE = ['pending', 'approved'];

// ---------- 비밀번호 해시 (scrypt) ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(String(pw), salt, 32);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

const digits = (s) => String(s || '').replace(/\D/g, '');
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const intIn = (v, min, max) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const maskName = (n) => (n.length <= 1 ? n : n[0] + '*'.repeat(n.length - 2) + (n.length > 2 ? n.slice(-1) : '*'));

// ---------- 직렬화 ----------
function toPublic(r) {
  return {
    id: r.id,
    title: r.title,
    date: r.event_date,
    start: toHHMM(r.start_min),
    end: toHHMM(r.end_min),
    department: r.department,
    manager: maskName(r.manager_name),
    status: r.status,
    statusLabel: STATUS[r.status],
  };
}
function toPrivate(r) {
  return {
    ...toPublic(r),
    manager: r.manager_name,
    phone: r.manager_phone,
    email: r.manager_email,
    attendees: r.attendees,
    micWireless: r.mic_wireless,
    micWired: r.mic_wired,
    mode: r.mode,
    modeLabel: MODES[r.mode],
    recording: !!r.recording,
    projector: !!r.projector,
    notes: r.notes,
    adminMemo: r.admin_memo,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function createApp(options = {}) {
  const cfg = { ...defaultConfig, ...(options.config || {}) };
  const db = options.db || openDatabase(options.dbPath);
  const now = options.now || (() => new Date());

  const q = {
    conflicts: db.prepare(`
      SELECT * FROM reservations
      WHERE event_date = ? AND status IN ('pending','approved')
        AND start_min < ? AND end_min > ? AND id <> ?
      ORDER BY start_min`),
    insert: db.prepare(`
      INSERT INTO reservations (title, event_date, start_min, end_min, department, manager_name,
        manager_phone, manager_email, attendees, mic_wireless, mic_wired, mode, recording, projector,
        notes, password_hash)
      VALUES (@title, @event_date, @start_min, @end_min, @department, @manager_name, @manager_phone,
        @manager_email, @attendees, @mic_wireless, @mic_wired, @mode, @recording, @projector, @notes,
        @password_hash)`),
    byId: db.prepare('SELECT * FROM reservations WHERE id = ?'),
    byRange: db.prepare(`
      SELECT * FROM reservations WHERE event_date BETWEEN ? AND ? AND status IN ('pending','approved')
      ORDER BY event_date, start_min`),
    byPhone: db.prepare('SELECT * FROM reservations WHERE manager_phone = ? ORDER BY event_date DESC, start_min'),
    setStatus: db.prepare(`
      UPDATE reservations SET status = ?, admin_memo = COALESCE(?, admin_memo),
        updated_at = datetime('now','localtime') WHERE id = ?`),
  };

  // 중복 검사 + 삽입을 하나의 IMMEDIATE 트랜잭션으로 묶어 동시 요청 간 경쟁 상태를 막는다.
  const createTx = db.transaction((row) => {
    const conflicts = q.conflicts.all(row.event_date, row.end_min, row.start_min, -1);
    if (conflicts.length) return { conflicts };
    const info = q.insert.run(row);
    return { id: Number(info.lastInsertRowid) };
  });

  const statusTx = db.transaction((id, status, memo) => {
    const r = q.byId.get(id);
    if (!r) return { notFound: true };
    if (ACTIVE.includes(status) && !ACTIVE.includes(r.status)) {
      // 반려/취소 건을 되살릴 때도 시간대 중복을 다시 확인
      const conflicts = q.conflicts.all(r.event_date, r.end_min, r.start_min, r.id);
      if (conflicts.length) return { conflicts };
    }
    q.setStatus.run(status, memo, id);
    return { row: q.byId.get(id) };
  });

  /** 요청 본문 검증. 오류 목록과 정규화된 행을 돌려준다. */
  function validate(body) {
    const errors = [];
    const title = str(body.title, 100);
    const date = str(body.date, 10);
    const start = toMinutes(body.start);
    const end = toMinutes(body.end);
    const department = str(body.department, 60);
    const name = str(body.managerName, 30);
    const phone = digits(body.managerPhone);
    const email = str(body.managerEmail, 100);
    const attendees = body.attendees === '' || body.attendees == null ? null : intIn(body.attendees, 1, cfg.capacity);
    const micWireless = intIn(body.micWireless ?? 0, 0, cfg.maxMicWireless);
    const micWired = intIn(body.micWired ?? 0, 0, cfg.maxMicWired);
    const mode = str(body.mode, 10);
    const password = String(body.password ?? '');

    if (!title) errors.push('회의/행사 제목을 입력해 주세요.');
    if (!isValidDate(date)) errors.push('일자가 올바르지 않습니다.');
    else {
      const min = todayPlus(cfg.minLeadDays, now());
      const max = todayPlus(cfg.maxAheadDays, now());
      if (date < min) errors.push(`예약은 ${min} 이후 일자부터 신청할 수 있습니다.`);
      if (date > max) errors.push(`예약은 ${max} 까지만 신청할 수 있습니다.`);
    }
    if (start === null || end === null) errors.push('시작/종료 시간을 선택해 주세요.');
    else {
      if (start >= end) errors.push('종료 시간은 시작 시간보다 늦어야 합니다.');
      if (start < cfg.openMin || end > cfg.closeMin)
        errors.push(`운영 시간(${toHHMM(cfg.openMin)}~${toHHMM(cfg.closeMin)}) 내에서 신청해 주세요.`);
      if (start % cfg.slotMin || end % cfg.slotMin) errors.push(`시간은 ${cfg.slotMin}분 단위로 선택해 주세요.`);
    }
    if (!department) errors.push('소속(부서)을 입력해 주세요.');
    if (!name) errors.push('담당자 성명을 입력해 주세요.');
    if (phone.length < 9 || phone.length > 11) errors.push('담당자 연락처를 정확히 입력해 주세요.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('이메일 형식이 올바르지 않습니다.');
    if (attendees === null && body.attendees !== '' && body.attendees != null)
      errors.push(`참석 인원은 1~${cfg.capacity}명 사이로 입력해 주세요.`);
    if (micWireless === null) errors.push(`무선 마이크는 0~${cfg.maxMicWireless}개까지 신청할 수 있습니다.`);
    if (micWired === null) errors.push(`유선 마이크는 0~${cfg.maxMicWired}개까지 신청할 수 있습니다.`);
    if (!MODES[mode]) errors.push('진행 방식(온라인/오프라인)을 선택해 주세요.');
    if (password.length < 4) errors.push('조회/취소용 비밀번호를 4자 이상 입력해 주세요.');

    return {
      errors,
      row: {
        title,
        event_date: date,
        start_min: start,
        end_min: end,
        department,
        manager_name: name,
        manager_phone: phone,
        manager_email: email || null,
        attendees,
        mic_wireless: micWireless,
        mic_wired: micWired,
        mode,
        recording: body.recording === true || body.recording === 'true' || body.recording === 'on' ? 1 : 0,
        projector: body.projector === true || body.projector === 'true' || body.projector === 'on' ? 1 : 0,
        notes: str(body.notes, 1000) || null,
        password_hash: errors.length ? null : hashPassword(password),
      },
    };
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const api = express.Router();

  api.get('/config', (req, res) => {
    res.json({
      venueName: cfg.venueName,
      open: toHHMM(cfg.openMin),
      close: toHHMM(cfg.closeMin),
      slotMinutes: cfg.slotMin,
      minDate: todayPlus(cfg.minLeadDays, now()),
      maxDate: todayPlus(cfg.maxAheadDays, now()),
      maxMicWireless: cfg.maxMicWireless,
      maxMicWired: cfg.maxMicWired,
      capacity: cfg.capacity,
      modes: MODES,
    });
  });

  // 달력/일정표용 공개 목록 (개인정보 마스킹). ?month=YYYY-MM 또는 ?date=YYYY-MM-DD
  api.get('/reservations', (req, res) => {
    let from;
    let to;
    if (isValidDate(req.query.date)) {
      from = to = req.query.date;
    } else if (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.month || ''))) {
      from = `${req.query.month}-01`;
      to = `${req.query.month}-31`;
    } else {
      return res.status(400).json({ error: 'month(YYYY-MM) 또는 date(YYYY-MM-DD)를 지정해 주세요.' });
    }
    res.json(q.byRange.all(from, to).map(toPublic));
  });

  // 실시간 중복 확인
  api.get('/availability', (req, res) => {
    const { date } = req.query;
    const start = toMinutes(req.query.start);
    const end = toMinutes(req.query.end);
    if (!isValidDate(date) || start === null || end === null || start >= end)
      return res.status(400).json({ error: '일자와 시간을 올바르게 지정해 주세요.' });
    const conflicts = q.conflicts.all(date, end, start, -1).map(toPublic);
    res.json({ available: conflicts.length === 0, conflicts });
  });

  api.post('/reservations', (req, res) => {
    const { errors, row } = validate(req.body || {});
    if (errors.length) return res.status(400).json({ error: errors[0], errors });
    let result;
    try {
      result = createTx.immediate(row);
    } catch (e) {
      if (String(e.message).includes('TIME_SLOT_CONFLICT')) result = { conflicts: q.conflicts.all(row.event_date, row.end_min, row.start_min, -1) };
      else throw e;
    }
    if (result.conflicts) {
      return res.status(409).json({
        error: '선택한 시간대에 이미 예약이 있습니다. 다른 시간을 선택해 주세요.',
        conflicts: result.conflicts.map(toPublic),
      });
    }
    res.status(201).json(toPrivate(q.byId.get(result.id)));
  });

  // 본인 예약 조회: 연락처 + 비밀번호
  api.post('/reservations/lookup', (req, res) => {
    const phone = digits(req.body?.phone);
    const pw = String(req.body?.password ?? '');
    if (!phone || !pw) return res.status(400).json({ error: '연락처와 비밀번호를 입력해 주세요.' });
    const rows = q.byPhone.all(phone).filter((r) => verifyPassword(pw, r.password_hash));
    res.json(rows.map(toPrivate));
  });

  api.post('/reservations/:id/cancel', (req, res) => {
    const r = q.byId.get(Number(req.params.id));
    if (!r || !verifyPassword(String(req.body?.password ?? ''), r.password_hash))
      return res.status(403).json({ error: '예약 정보 또는 비밀번호가 일치하지 않습니다.' });
    if (!ACTIVE.includes(r.status)) return res.status(400).json({ error: '이미 처리가 끝난 예약입니다.' });
    const out = statusTx(r.id, 'cancelled', null);
    res.json(toPrivate(out.row));
  });

  // ---------- 관리자 ----------
  const admin = express.Router();
  admin.use((req, res, next) => {
    if (!safeEqual(req.get('x-admin-password') || '', cfg.adminPassword))
      return res.status(401).json({ error: '관리자 인증이 필요합니다.' });
    next();
  });

  admin.get('/reservations', (req, res) => {
    const where = [];
    const args = [];
    if (STATUS[req.query.status]) { where.push('status = ?'); args.push(req.query.status); }
    if (isValidDate(req.query.from)) { where.push('event_date >= ?'); args.push(req.query.from); }
    if (isValidDate(req.query.to)) { where.push('event_date <= ?'); args.push(req.query.to); }
    const sql = `SELECT * FROM reservations ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                 ORDER BY event_date, start_min`;
    res.json(db.prepare(sql).all(...args).map(toPrivate));
  });

  admin.patch('/reservations/:id', (req, res) => {
    const status = req.body?.status;
    if (!STATUS[status]) return res.status(400).json({ error: '올바르지 않은 상태값입니다.' });
    const memo = req.body?.adminMemo == null ? null : str(req.body.adminMemo, 500);
    let out;
    try {
      out = statusTx.immediate(Number(req.params.id), status, memo);
    } catch (e) {
      if (!String(e.message).includes('TIME_SLOT_CONFLICT')) throw e;
      out = { conflicts: [] };
    }
    if (out.notFound) return res.status(404).json({ error: '예약을 찾을 수 없습니다.' });
    if (out.conflicts)
      return res.status(409).json({ error: '해당 시간대에 다른 예약이 있어 변경할 수 없습니다.', conflicts: out.conflicts.map(toPublic) });
    res.json(toPrivate(out.row));
  });

  admin.get('/export.csv', (req, res) => {
    const rows = db.prepare('SELECT * FROM reservations ORDER BY event_date, start_min').all().map(toPrivate);
    const head = ['번호', '상태', '일자', '시작', '종료', '제목', '소속', '담당자', '연락처', '이메일', '인원',
      '무선마이크', '유선마이크', '진행방식', '녹화', '빔프로젝터', '기타문의', '관리자메모', '신청일시'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = rows.map((r) => [r.id, r.statusLabel, r.date, r.start, r.end, r.title, r.department, r.manager,
      r.phone, r.email, r.attendees, r.micWireless, r.micWired, r.modeLabel, r.recording ? 'Y' : 'N',
      r.projector ? 'Y' : 'N', r.notes, r.adminMemo, r.createdAt].map(esc).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mr2-reservations.csv"');
    res.send('﻿' + [head.map(esc).join(','), ...lines].join('\r\n'));
  });

  api.use('/admin', admin);
  app.use('/api', api);

  app.use('/api', (req, res) => res.status(404).json({ error: '요청한 API가 없습니다.' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: '요청 형식이 올바르지 않습니다.' });
    console.error(err);
    res.status(500).json({ error: '서버 오류가 발생했습니다.' });
  });

  app.locals.db = db;
  return app;
}

module.exports = { createApp };
