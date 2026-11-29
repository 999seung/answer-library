import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  DB_PATH,
  DATA_DIR,
  FILES_DIR,
  closeDb,
  getDb,
  randomId,
} from "@/lib/server/db";
import { ApiError } from "@/lib/server/errors";
import { estimateZipSize, type ZipDataEntry, type ZipEntry, type ZipFileEntry } from "@/lib/server/zip";
import { extractZip } from "@/lib/server/zip-read";

const TMP_DIR = path.join(DATA_DIR, ".tmp");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const MAX_ARCHIVE_BYTES = 4_000_000_000; // ZIP32 한계에 여유를 둔 값

function stampName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function dateName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

interface WalkedFile {
  absolute: string;
  relative: string;
  size: number;
}

function walkFiles(root: string, prefix = ""): WalkedFile[] {
  if (!fs.existsSync(root)) return [];
  const output: WalkedFile[] = [];

  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const absolute = path.join(root, entry.name);
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      output.push(...walkFiles(absolute, relative));
    } else if (entry.isFile()) {
      const stat = fs.statSync(absolute);
      output.push({ absolute, relative, size: stat.size });
    }
  }
  return output;
}

export interface BackupArchive {
  archiveName: string;
  entries: ZipEntry[];
  contentLength: number;
  setCount: number;
  fileCount: number;
  totalBytes: number;
  snapshotPath: string;
}

function manifest(input: {
  setCount: number;
  fileCount: number;
  totalBytes: number;
  createdAt: Date;
}): string {
  return [
    "\uFEFF수학 답지 라이브러리 — 전체 백업",
    `만든 시각: ${input.createdAt.toLocaleString("ko-KR")}`,
    "",
    "이 ZIP에는 다음이 들어 있습니다.",
    "  · library.db  — 반·학생·카테고리·답지·메모·상태",
    "  · files/      — 사진·PDF 원본과 썸네일",
    "",
    `답지 ${input.setCount}개 · 파일 ${input.fileCount}개 · ${(
      input.totalBytes /
      (1024 * 1024)
    ).toFixed(1)}MB`,
    "",
    "복원: 앱의 관리 → 저장소 → 백업에서 복원에서 이 ZIP을 선택하세요.",
    "복원 전 현재 자료는 data/backups 폴더에 자동으로 보관됩니다.",
  ].join("\r\n");
}

/** SQLite WAL을 본 파일에 합친 뒤 스냅샷을 만든다. */
function snapshotDatabase(): { path: string; size: number } {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const db = getDb();
  try {
    db.exec("pragma wal_checkpoint(TRUNCATE)");
  } catch {
    /* 다른 연결이 읽고 있으면 복사본으로도 충분하다. */
  }

  const target = path.join(TMP_DIR, `backup-${randomId()}.db`);
  fs.copyFileSync(DB_PATH, target);
  return { path: target, size: fs.statSync(target).size };
}

/** data 폴더 전체(DB + files)를 ZIP으로 묶을 준비를 한다. */
export function buildBackupArchive(): BackupArchive {
  const createdAt = new Date();
  const snapshot = snapshotDatabase();
  const files = walkFiles(FILES_DIR);

  const setCount = Number(
    (getDb().prepare("select count(*) as count from answer_sets where deleted_at is null").get() as {
      count?: number;
    }).count ?? 0,
  );
  const totalFileBytes = files.reduce((sum, file) => sum + file.size, 0);

  const entries: ZipEntry[] = [
    {
      kind: "file",
      filePath: snapshot.path,
      entryName: "library.db",
      size: snapshot.size,
    } satisfies ZipFileEntry,
    ...files.map(
      (file) =>
        ({
          kind: "file",
          filePath: file.absolute,
          entryName: `files/${file.relative}`,
          size: file.size,
        }) satisfies ZipFileEntry,
    ),
  ];

  const info: ZipDataEntry = {
    kind: "data",
    entryName: "_백업정보.txt",
    data: Buffer.from(
      manifest({
        setCount,
        fileCount: files.length,
        totalBytes: totalFileBytes,
        createdAt,
      }),
      "utf8",
    ),
  };
  entries.push(info);

  const contentLength = estimateZipSize(entries);
  if (contentLength > MAX_ARCHIVE_BYTES) {
    throw new ApiError(
      "백업 파일이 4GB를 넘어 만들 수 없습니다. 파일을 정리한 뒤 다시 시도해 주세요.",
      "ARCHIVE_TOO_LARGE",
      413,
    );
  }

  return {
    archiveName: `수학답지백업_${dateName(createdAt)}.zip`,
    entries,
    contentLength,
    setCount,
    fileCount: files.length,
    totalBytes: totalFileBytes,
    snapshotPath: snapshot.path,
  };
}

interface DbCounts {
  sets: number;
  files: number;
  bytes: number;
}

function inspectDatabase(filePath: string): DbCounts {
  let db: DatabaseSync;
  try {
    db = new DatabaseSync(filePath);
  } catch {
    throw new ApiError("백업 안의 library.db 를 열지 못했습니다.", "BAD_BACKUP", 400);
  }

  try {
    const tables = new Set(
      (db.prepare("select name from sqlite_master where type = 'table'").all() as Array<{
        name?: unknown;
      }>).map((row) => String(row.name ?? "")),
    );
    if (!tables.has("answer_sets") || !tables.has("answer_files")) {
      throw new ApiError(
        "이 ZIP은 수학 답지 라이브러리 백업이 아닙니다. (library.db 형식 불일치)",
        "BAD_BACKUP",
        400,
      );
    }

    const setRow = db
      .prepare("select count(*) as count from answer_sets where deleted_at is null")
      .get() as { count?: number };
    const fileRow = db
      .prepare("select count(*) as count, coalesce(sum(file_size), 0) as bytes from answer_files")
      .get() as { count?: number; bytes?: number };

    return {
      sets: Number(setRow.count ?? 0),
      files: Number(fileRow.count ?? 0),
      bytes: Number(fileRow.bytes ?? 0),
    };
  } finally {
    db.close();
  }
}

function moveIfExists(from: string, to: string): void {
  if (fs.existsSync(from)) fs.renameSync(from, to);
}

function removeIfExists(target: string): void {
  if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
}

function pruneSafetyBackups(keep = 3): void {
  if (!fs.existsSync(BACKUP_DIR)) return;
  const dirs = fs
    .readdirSync(BACKUP_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("safety-"))
    .map((entry) => entry.name)
    .sort()
    .reverse();

  for (const name of dirs.slice(keep)) {
    removeIfExists(path.join(BACKUP_DIR, name));
  }
}

/** 복원이 동시에 두 번 실행되지 않게 한다. */
export function beginRestore(): boolean {
  if (globalThis.__answerLibraryRestoring) return false;
  globalThis.__answerLibraryRestoring = true;
  return true;
}

export function endRestore(): void {
  globalThis.__answerLibraryRestoring = false;
}

declare global {
  // eslint-disable-next-line no-var
  var __answerLibraryRestoring: boolean | undefined;
}

/**
 * 백업 ZIP을 검증한 뒤 현재 data 폴더를 교체한다.
 * 실패하면 `data/backups/safety-*`에 보관한 기존 자료를 되돌린다.
 */
export function restoreBackupZip(zipPath: string): DbCounts & { safetyPath: string } {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const extracted = path.join(TMP_DIR, `restore-${randomId()}`);

  try {
    extractZip(zipPath, extracted);

    const incomingDb = path.join(extracted, "library.db");
    if (!fs.existsSync(incomingDb)) {
      throw new ApiError("백업 ZIP 안에 library.db 가 없습니다.", "BAD_BACKUP", 400);
    }
    const counts = inspectDatabase(incomingDb);
    const incomingFiles = path.join(extracted, "files");

    const safetyPath = path.join(BACKUP_DIR, `safety-${stampName()}`);
    fs.mkdirSync(safetyPath, { recursive: true });

    closeDb();

    try {
      // 기존 DB(및 WAL)와 파일을 안전 폴더로 옮긴다.
      moveIfExists(DB_PATH, path.join(safetyPath, "library.db"));
      moveIfExists(`${DB_PATH}-wal`, path.join(safetyPath, "library.db-wal"));
      moveIfExists(`${DB_PATH}-shm`, path.join(safetyPath, "library.db-shm"));
      moveIfExists(FILES_DIR, path.join(safetyPath, "files"));

      fs.mkdirSync(FILES_DIR, { recursive: true });
      fs.copyFileSync(incomingDb, DB_PATH);
      if (fs.existsSync(incomingFiles)) {
        fs.cpSync(incomingFiles, FILES_DIR, { recursive: true });
      }

      // 새 DB를 열어 스키마 마이그레이션이 정상인지 확인한다.
      const db = getDb();
      db.prepare("select count(*) from answer_sets").get();

      pruneSafetyBackups();
      return { ...counts, safetyPath };
    } catch (caught) {
      // 새 자료를 지우고 기존 자료를 되돌린다.
      closeDb();
      removeIfExists(DB_PATH);
      removeIfExists(`${DB_PATH}-wal`);
      removeIfExists(`${DB_PATH}-shm`);
      removeIfExists(FILES_DIR);

      moveIfExists(path.join(safetyPath, "library.db"), DB_PATH);
      moveIfExists(path.join(safetyPath, "library.db-wal"), `${DB_PATH}-wal`);
      moveIfExists(path.join(safetyPath, "library.db-shm"), `${DB_PATH}-shm`);
      moveIfExists(path.join(safetyPath, "files"), FILES_DIR);
      getDb();

      throw new ApiError(
        "복원에 실패해 기존 자료를 되돌렸습니다. 백업 파일을 확인해 주세요.",
        "RESTORE_FAILED",
        500,
      );
    }
  } finally {
    removeIfExists(extracted);
    removeIfExists(zipPath);
  }
}
