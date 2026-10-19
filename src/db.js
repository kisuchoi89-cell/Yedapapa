'use strict';

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

/**
 * SQLite 데이터베이스 초기화.
 * 시간은 "자정 기준 분(minute)" 정수로 저장해 비교 연산을 정확하게 한다. (예: 09:30 → 570)
 * 중복 방지는 두 겹으로 한다.
 *   1) 애플리케이션: 트랜잭션 안에서 겹치는 예약을 조회한 뒤 삽입 (사용자에게 충돌 내역 안내)
 *   2) 데이터베이스: BEFORE INSERT/UPDATE 트리거가 겹치는 예약을 최종 차단 (동시 요청·직접 수정 대비)
 */
function openDatabase(dbPath) {
  const file = dbPath || process.env.DB_PATH || path.join(__dirname, '..', 'data', 'reservations.db');
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });

  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS reservations (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      title           TEXT    NOT NULL,
      event_date      TEXT    NOT NULL,              -- YYYY-MM-DD
      start_min       INTEGER NOT NULL,              -- 자정 기준 분
      end_min         INTEGER NOT NULL,
      department      TEXT    NOT NULL,
      manager_name    TEXT    NOT NULL,
      manager_phone   TEXT    NOT NULL,
      manager_email   TEXT,
      attendees       INTEGER,
      mic_wireless    INTEGER NOT NULL DEFAULT 0,
      mic_wired       INTEGER NOT NULL DEFAULT 0,
      mode            TEXT    NOT NULL CHECK (mode IN ('offline','online','hybrid')),
      recording       INTEGER NOT NULL DEFAULT 0,
      projector       INTEGER NOT NULL DEFAULT 0,
      notes           TEXT,
      password_hash   TEXT    NOT NULL,
      status          TEXT    NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','approved','rejected','cancelled')),
      admin_memo      TEXT,
      created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      CHECK (start_min >= 0 AND end_min <= 1440 AND start_min < end_min)
    );

    CREATE INDEX IF NOT EXISTS idx_res_date ON reservations(event_date, status);

    -- 시간대 중복 차단: [start, end) 반열린 구간이 겹치면 거부.
    -- 대기(pending)·승인(approved) 상태만 시간을 점유한다.
    CREATE TRIGGER IF NOT EXISTS trg_res_no_overlap_insert
    BEFORE INSERT ON reservations
    WHEN NEW.status IN ('pending','approved')
    BEGIN
      SELECT RAISE(ABORT, 'TIME_SLOT_CONFLICT')
      WHERE EXISTS (
        SELECT 1 FROM reservations r
        WHERE r.event_date = NEW.event_date
          AND r.status IN ('pending','approved')
          AND r.start_min < NEW.end_min
          AND r.end_min   > NEW.start_min
      );
    END;

    CREATE TRIGGER IF NOT EXISTS trg_res_no_overlap_update
    BEFORE UPDATE OF event_date, start_min, end_min, status ON reservations
    WHEN NEW.status IN ('pending','approved')
    BEGIN
      SELECT RAISE(ABORT, 'TIME_SLOT_CONFLICT')
      WHERE EXISTS (
        SELECT 1 FROM reservations r
        WHERE r.id <> NEW.id
          AND r.event_date = NEW.event_date
          AND r.status IN ('pending','approved')
          AND r.start_min < NEW.end_min
          AND r.end_min   > NEW.start_min
      );
    END;
  `);

  return db;
}

module.exports = { openDatabase };
