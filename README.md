# MR2 미래창조홀 예약 시스템

MR2 미래창조홀 대강당 예약과 방송실 지원 신청을 위한 Node.js 웹 애플리케이션입니다.

## 주요 기능

| 화면 | 내용 |
| --- | --- |
| 홈 · 안내 | 시설 소개, 안내사항, 예약 관련 안내, 예약 절차, 문의처 |
| 예약하기 | 월간 달력(일자별 예약 건수), 시간대별 타임라인, 실시간 중복 확인, 방송실 지원 신청서 |
| 예약조회 | 연락처 + 비밀번호로 본인 예약 조회 및 취소 |
| 관리자 (`/admin.html`) | 승인/반려/취소, 관리자 메모, 상태·기간 필터, CSV 다운로드 |

### 방송실 지원 신청서 항목
- 회의/행사 제목, 일자, 시작/종료 시간, 예상 참석 인원
- 담당자 정보: 소속(부서), 성명, 연락처, 이메일
- 필요사항: 무선/유선 마이크 수량, 진행 방식(오프라인/온라인/병행), 녹화 필요, 빔프로젝터·화면 송출, 기타 문의사항
- 조회/취소용 비밀번호 (scrypt 해시로 저장)

### 시간대 중복 방지
시간은 자정 기준 분(정수)으로 저장하고 `[시작, 종료)` 반열린 구간으로 비교합니다.
`기존.시작 < 신규.종료 AND 기존.종료 > 신규.시작` 이면 겹침이며, 10:00~12:00 다음에 12:00~13:00 처럼 맞닿는 예약은 허용됩니다.
승인대기(pending)·승인(approved) 상태가 시간을 점유하고, 반려·취소된 예약은 시간을 비웁니다.

1. **화면**: 날짜/시간 선택 시 `/api/availability`로 즉시 겹침 여부와 충돌 예약을 표시
2. **서버**: 겹침 조회와 삽입을 하나의 `BEGIN IMMEDIATE` 트랜잭션으로 처리해 동시 신청 경쟁을 차단 (409 응답)
3. **DB**: SQLite `BEFORE INSERT/UPDATE` 트리거가 겹치는 행을 최종 거부 (관리자가 취소 건을 되살릴 때도 재검사)

## 실행

**Windows에서 가장 쉬운 방법:** 폴더 안의 `START.bat`을 더블클릭하면 첫 실행 시 설치 후 서버를 켜고 브라우저를 엽니다.

```bash
npm install
ADMIN_PASSWORD=원하는비밀번호 npm start    # http://localhost:3000
npm test                                  # 중복 체크·검증 테스트
```

Windows 명령 프롬프트(cmd)에서는 환경변수를 한 줄씩 설정합니다.

```bat
set ADMIN_PASSWORD=원하는비밀번호
npm start
```

Node.js 22.13 이상(LTS 권장). Node에 내장된 SQLite를 사용하므로 별도 데이터베이스 설치나 빌드 도구(Python, Visual Studio)가 필요 없습니다. 데이터는 `data/reservations.db`(SQLite)에 저장됩니다.

## 인터넷 주소(URL)로 배포 (Render)

저장소의 `render.yaml`이 배포 설정입니다. Render(https://render.com)에 GitHub 계정으로 가입한 뒤
**New → Blueprint**에서 이 저장소와 브랜치를 고르고, `ADMIN_PASSWORD`만 입력하면 됩니다.
완료되면 `https://mr2-reservation.onrender.com` 형태의 주소가 생깁니다.
예약 데이터는 영구 디스크(`/var/data`)에 저장되므로 유료 Starter 플랜이 필요합니다. 무료 플랜은 재시작 때 데이터가 지워집니다.

## 환경변수

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `PORT` | 3000 | 서버 포트 |
| `TZ` | (서버 기본값) | 시간대. 해외 서버에서는 `Asia/Seoul`로 설정 |
| `ADMIN_PASSWORD` | admin1234 | 관리자 비밀번호 (**운영 시 반드시 변경**) |
| `DB_PATH` | data/reservations.db | SQLite 파일 경로 |
| `OPEN_HOUR` / `CLOSE_HOUR` | 8 / 22 | 운영 시간 |
| `SLOT_MINUTES` | 30 | 예약 단위(분) |
| `MIN_LEAD_DAYS` / `MAX_AHEAD_DAYS` | 1 / 90 | 최소 n일 전 ~ 최대 n일 후까지 신청 |
| `MAX_MIC_WIRELESS` / `MAX_MIC_WIRED` | 8 / 6 | 마이크 최대 수량 |
| `CAPACITY` | 300 | 수용 인원 |

안내 문구·문의처(내선 번호)는 `public/index.html`에서 수정하세요.

## API

| Method | Path | 설명 |
| --- | --- | --- |
| GET | `/api/config` | 운영 설정 |
| GET | `/api/reservations?month=YYYY-MM` 또는 `?date=YYYY-MM-DD` | 공개 예약 현황 (담당자명 마스킹) |
| GET | `/api/availability?date=&start=HH:MM&end=HH:MM` | 중복 확인 |
| POST | `/api/reservations` | 예약 신청 (중복 시 409) |
| POST | `/api/reservations/lookup` | `{phone, password}` 본인 예약 조회 |
| POST | `/api/reservations/:id/cancel` | `{password}` 예약 취소 |
| GET/PATCH | `/api/admin/reservations[/:id]` | 관리자 목록/상태 변경 (`x-admin-password` 헤더) |
| GET | `/api/admin/export.csv` | 엑셀용 CSV |

## 구조

```
server.js            서버 진입점
src/app.js           Express 라우트, 검증, 중복 체크 트랜잭션
src/db.js            SQLite 스키마 + 중복 방지 트리거
src/time.js          시간 변환·겹침 판정
src/config.js        운영 정책
public/              프론트엔드 (index.html, admin.html, css, js)
test/                node:test 테스트
```
