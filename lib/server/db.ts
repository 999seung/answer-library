import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * 이 컴퓨터에만 저장되는 데이터 위치.
 *   data/library.db            ← 목록·메모 등 기록
 *   data/files/answer-sets/... ← 실제 사진/PDF 원본과 썸네일
 *
 * 이 `data` 폴더만 통째로 복사하면 그대로 백업이 된다.
 *
 * `ANSWER_LIBRARY_DATA_DIR` 환경변수로 위치를 바꿀 수 있다.
 * (Docker 볼륨, 다른 드라이브, 외부 백업 폴더 등)
 */
const DATA_DIR_OVERRIDE = process.env.ANSWER_LIBRARY_DATA_DIR?.trim();
export const DATA_DIR = DATA_DIR_OVERRIDE
  ? path.resolve(DATA_DIR_OVERRIDE)
  : path.join(process.cwd(), "data");
export const FILES_DIR = path.join(DATA_DIR, "files");
export const DB_PATH = path.join(DATA_DIR, "library.db");

const SCHEMA = `
create table if not exists classes (
  id          text primary key,
  name        text not null,
  sort_order  integer not null default 0,
  created_at  text not null,
  archived_at text
);

create table if not exists students (
  id         text primary key,
  name       text not null,
  memo       text,
  active     integer not null default 1,
  created_at text not null,
  updated_at text not null
);

create table if not exists class_students (
  id         text primary key,
  class_id   text not null references classes (id) on delete cascade,
  student_id text not null references students (id) on delete cascade,
  joined_at  text not null,
  left_at    text
);

create unique index if not exists class_students_active_unique
  on class_students (student_id) where left_at is null;
create index if not exists class_students_class_idx
  on class_students (class_id) where left_at is null;
create index if not exists class_students_student_idx
  on class_students (student_id) where left_at is null;

create table if not exists answer_categories (
  id          text primary key,
  name        text not null,
  sort_order  integer not null default 0,
  created_at  text not null,
  archived_at text
);

create table if not exists answer_sets (
  id               text primary key,
  title            text not null,
  category_id      text references answer_categories (id),
  student_id       text references students (id),
  class_id         text references classes (id),
  answer_date      text,
  worksheet_name   text,
  worksheet_number text,
  chapter          text,
  status           text not null default 'incomplete'
                   check (status in ('incomplete', 'completed')),
  memo             text,
  sort_order       integer not null default 0,
  created_at       text not null,
  updated_at       text not null,
  deleted_at       text
);

create index if not exists answer_sets_created_idx
  on answer_sets (deleted_at, created_at desc);
create index if not exists answer_sets_category_idx on answer_sets (category_id);
create index if not exists answer_sets_student_idx on answer_sets (student_id);
create index if not exists answer_sets_class_idx on answer_sets (class_id);

create table if not exists answer_files (
  id                text primary key,
  answer_set_id     text not null references answer_sets (id) on delete cascade,
  original_filename text not null,
  storage_path      text not null unique,
  mime_type         text not null,
  file_size         integer not null,
  sort_order        integer not null default 0,
  page_count        integer,
  thumbnail_path    text,
  checksum          text,
  created_at        text not null
);

create index if not exists answer_files_set_order_idx
  on answer_files (answer_set_id, sort_order);
create index if not exists answer_files_checksum_idx
  on answer_files (answer_set_id, checksum);
`;

function openDatabase(): DatabaseSync {
  fs.mkdirSync(FILES_DIR, { recursive: true });

  const db = new DatabaseSync(DB_PATH);
  db.exec("pragma journal_mode = WAL");
  db.exec("pragma foreign_keys = ON");
  db.exec("pragma busy_timeout = 5000");
  db.exec("pragma encoding = 'UTF-8'");
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

type ColumnRow = { name?: unknown };

/** 기존 데이터베이스에 새 열을 더한다. 이미 있으면 아무 일도 하지 않는다. */
function migrate(db: DatabaseSync): void {
  const columns = new Set(
    (db.prepare("pragma table_info(answer_sets)").all() as ColumnRow[]).map((row) =>
      String(row.name ?? ""),
    ),
  );

  if (!columns.has("sort_order")) {
    db.exec("alter table answer_sets add column sort_order integer not null default 0");
  }

  // 끌어서 정렬하기 전에 만든 답지는 등록 순서대로 초기화한다.
  const unset = db
    .prepare("select count(*) as count from answer_sets where sort_order = 0")
    .get() as { count?: number } | undefined;
  if (Number(unset?.count ?? 0) > 0) {
    db.exec("update answer_sets set sort_order = rowid where sort_order = 0");
  }

  db.exec("create index if not exists answer_sets_order_idx on answer_sets (deleted_at, sort_order)");
}

declare global {
  // eslint-disable-next-line no-var
  var __answerLibraryDb: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (!globalThis.__answerLibraryDb) {
    globalThis.__answerLibraryDb = openDatabase();
  }
  return globalThis.__answerLibraryDb;
}

/** 백업 복원처럼 데이터베이스 파일을 바꿔야 할 때 연결을 닫는다. */
export function closeDb(): void {
  const db = globalThis.__answerLibraryDb;
  globalThis.__answerLibraryDb = undefined;
  if (!db) return;
  try {
    db.close();
  } catch {
    /* 이미 닫혔으면 무시한다. */
  }
}

export function now(): string {
  return new Date().toISOString();
}

export function randomId(): string {
  return crypto.randomUUID();
}

/**
 * `answer-sets/{setId}/{fileId}` 같은 상대 경로를 실제 디스크 경로로 바꾼다.
 * `data/files` 밖으로 나가는 경로는 거부한다.
 */
export function resolveStoredPath(segments: string[]): string | null {
  if (segments.length === 0) return null;
  if (segments.some((segment) => !segment || segment === "." || segment === ".." || /[\\/:*?"<>|]/.test(segment))) {
    return null;
  }

  const target = path.resolve(FILES_DIR, ...segments);
  const root = path.resolve(FILES_DIR);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

export function toStoredPath(segments: string[]): string {
  return segments.join("/");
}
