'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../src/app');
const { overlaps, todayPlus } = require('../src/time');

const ADMIN = 'test-admin';
const DATE = todayPlus(7);

async function start() {
  const app = createApp({ dbPath: ':memory:', config: { adminPassword: ADMIN } });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { server, call, db: app.locals.db };
}

const form = (over = {}) => ({
  title: '전사 워크숍',
  date: DATE,
  start: '10:00',
  end: '12:00',
  department: '경영지원팀',
  managerName: '홍길동',
  managerPhone: '010-1234-5678',
  micWireless: 2,
  micWired: 1,
  mode: 'hybrid',
  recording: true,
  notes: 'YouTube 송출 링크 필요',
  password: '1234',
  ...over,
});

test('overlaps: 반열린 구간 비교', () => {
  assert.strictEqual(overlaps(600, 720, 660, 780), true);
  assert.strictEqual(overlaps(600, 720, 720, 780), false); // 맞닿음은 허용
  assert.strictEqual(overlaps(600, 720, 540, 600), false);
  assert.strictEqual(overlaps(600, 720, 630, 690), true);  // 포함
  assert.strictEqual(overlaps(630, 690, 600, 720), true);  // 감쌈
});

test('예약 생성과 시간대 중복 차단', async (t) => {
  const { server, call, db } = await start();
  t.after(() => server.close());

  const ok = await call('POST', '/api/reservations', form());
  assert.strictEqual(ok.status, 201, JSON.stringify(ok.body));
  assert.strictEqual(ok.body.status, 'pending');
  assert.strictEqual(ok.body.phone, '01012345678');

  for (const [s, e] of [['11:00', '13:00'], ['09:00', '10:30'], ['10:30', '11:30'], ['09:00', '13:00'], ['10:00', '12:00']]) {
    const r = await call('POST', '/api/reservations', form({ start: s, end: e }));
    assert.strictEqual(r.status, 409, `${s}-${e} 는 거부되어야 함`);
    assert.strictEqual(r.body.conflicts[0].id, ok.body.id);
  }

  // 경계가 맞닿는 예약은 허용
  assert.strictEqual((await call('POST', '/api/reservations', form({ start: '12:00', end: '13:00' }))).status, 201);
  assert.strictEqual((await call('POST', '/api/reservations', form({ start: '08:00', end: '10:00' }))).status, 201);

  const av = await call('GET', `/api/availability?date=${DATE}&start=11:30&end=12:30`);
  assert.strictEqual(av.body.available, false);
  assert.strictEqual(av.body.conflicts.length, 2);

  // 공개 목록은 담당자 이름을 마스킹
  const list = await call('GET', `/api/reservations?date=${DATE}`);
  assert.strictEqual(list.body.length, 3);
  assert.strictEqual(list.body[1].manager, '홍*동');
  assert.strictEqual(list.body[1].phone, undefined);

  // DB 트리거가 앱 검사를 우회한 직접 삽입도 막는다
  assert.throws(() => db.prepare(`INSERT INTO reservations (title, event_date, start_min, end_min, department,
    manager_name, manager_phone, mode, password_hash) VALUES ('x', ?, 660, 690, 'd', 'n', '010', 'offline', 'h')`).run(DATE),
  /TIME_SLOT_CONFLICT/);
});

test('취소하면 해당 시간대가 다시 열리고, 되살릴 때 중복을 재검사', async (t) => {
  const { server, call } = await start();
  t.after(() => server.close());

  const a = (await call('POST', '/api/reservations', form())).body;
  const bad = await call('POST', `/api/reservations/${a.id}/cancel`, { password: 'wrong' });
  assert.strictEqual(bad.status, 403);
  const c = await call('POST', `/api/reservations/${a.id}/cancel`, { password: '1234' });
  assert.strictEqual(c.body.status, 'cancelled');

  const b = await call('POST', '/api/reservations', form({ title: '새 행사' }));
  assert.strictEqual(b.status, 201);

  const H = { 'x-admin-password': ADMIN };
  const revive = await call('PATCH', `/api/admin/reservations/${a.id}`, { status: 'approved' }, H);
  assert.strictEqual(revive.status, 409);
  const approve = await call('PATCH', `/api/admin/reservations/${b.body.id}`, { status: 'approved', adminMemo: '리허설 09:30' }, H);
  assert.strictEqual(approve.body.status, 'approved');
  assert.strictEqual(approve.body.adminMemo, '리허설 09:30');

  const mine = await call('POST', '/api/reservations/lookup', { phone: '01012345678', password: '1234' });
  assert.strictEqual(mine.body.length, 2);
});

test('입력값 검증', async (t) => {
  const { server, call } = await start();
  t.after(() => server.close());
  const cases = [
    form({ title: '' }),
    form({ start: '12:00', end: '11:00' }),
    form({ start: '07:00', end: '09:00' }),       // 운영시간 외
    form({ start: '10:15', end: '11:00' }),       // 30분 단위 아님
    form({ date: todayPlus(0) }),                 // 당일 (최소 1일 전)
    form({ date: '2026-02-30' }),
    form({ micWireless: 99 }),
    form({ mode: 'tv' }),
    form({ managerPhone: '12' }),
    form({ password: '1' }),
  ];
  for (const c of cases) assert.strictEqual((await call('POST', '/api/reservations', c)).status, 400, JSON.stringify(c));
  assert.strictEqual((await call('GET', '/api/admin/reservations')).status, 401);
});
