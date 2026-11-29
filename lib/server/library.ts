import fs from "node:fs";
import { getDb, now, randomId, resolveStoredPath } from "@/lib/server/db";
import { ApiError } from "@/lib/server/errors";
import type {
  AnswerFileRow,
  AnswerSetInput,
  AnswerSetRow,
  AnswerSetSummary,
  AnswerStatus,
  BatchResult,
  Catalogs,
  CategoryRow,
  ClassRow,
  DashboardStats,
  SortKey,
  StudentRow,
  TreeSet,
} from "@/lib/types";

type Row = Record<string, unknown>;

const DEFAULT_CATEGORIES = ["학습지 답지", "교재 답지", "단원평가", "모의고사"];

const SET_COLUMNS = new Set<keyof AnswerSetInput>([
  "title",
  "category_id",
  "student_id",
  "class_id",
  "answer_date",
  "worksheet_name",
  "worksheet_number",
  "chapter",
  "memo",
]);

/* ─────────────────────────── 행 변환 ─────────────────────────── */

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

function nullableText(value: unknown): string | null {
  return value == null ? null : String(value);
}

function mapClass(row: Row): ClassRow {
  return {
    id: text(row.id),
    name: text(row.name),
    sort_order: Number(row.sort_order ?? 0),
    created_at: text(row.created_at),
    archived_at: nullableText(row.archived_at),
  };
}

function mapStudent(row: Row): StudentRow {
  return {
    id: text(row.id),
    name: text(row.name),
    memo: nullableText(row.memo),
    active: Number(row.active ?? 1) === 1,
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

function mapCategory(row: Row): CategoryRow {
  return {
    id: text(row.id),
    name: text(row.name),
    sort_order: Number(row.sort_order ?? 0),
    created_at: text(row.created_at),
    archived_at: nullableText(row.archived_at),
  };
}

function mapSet(row: Row): AnswerSetRow {
  return {
    id: text(row.id),
    title: text(row.title),
    category_id: nullableText(row.category_id),
    student_id: nullableText(row.student_id),
    class_id: nullableText(row.class_id),
    answer_date: nullableText(row.answer_date),
    worksheet_name: nullableText(row.worksheet_name),
    worksheet_number: nullableText(row.worksheet_number),
    chapter: nullableText(row.chapter),
    status: row.status === "completed" ? "completed" : "incomplete",
    memo: nullableText(row.memo),
    sort_order: Number(row.sort_order ?? 0),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
    deleted_at: nullableText(row.deleted_at),
  };
}

function mapSummary(row: Row): AnswerSetSummary {
  return {
    ...mapSet(row),
    category_name: nullableText(row.category_name),
    student_name: nullableText(row.student_name),
    class_name: nullableText(row.class_name),
    file_count: Number(row.file_count ?? 0),
  };
}

function mapFile(row: Row): AnswerFileRow {
  return {
    id: text(row.id),
    answer_set_id: text(row.answer_set_id),
    original_filename: text(row.original_filename),
    storage_path: text(row.storage_path),
    mime_type: text(row.mime_type),
    file_size: Number(row.file_size ?? 0),
    sort_order: Number(row.sort_order ?? 0),
    page_count: row.page_count == null ? null : Number(row.page_count),
    thumbnail_path: nullableText(row.thumbnail_path),
    checksum: nullableText(row.checksum),
    created_at: text(row.created_at),
  };
}

/* ─────────────────────────── 카탈로그 ─────────────────────────── */

/** 카테고리가 하나도 없을 때만 기본 카테고리를 만든다. */
function ensureDefaultCategories(): void {
  const db = getDb();
  const row = db.prepare("select count(*) as count from answer_categories").get();
  if (Number((row as Row).count ?? 0) > 0) return;

  const statement = db.prepare(
    "insert into answer_categories (id, name, sort_order, created_at) values (?, ?, ?, ?)",
  );
  db.exec("begin");
  try {
    DEFAULT_CATEGORIES.forEach((name, index) => {
      statement.run(randomId(), name, (index + 1) * 10, now());
    });
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }
}

export function fetchCatalogs(): Catalogs {
  const db = getDb();
  ensureDefaultCategories();

  const classes = db
    .prepare("select * from classes order by sort_order asc, name asc")
    .all()
    .map(mapClass);
  const students = db
    .prepare("select * from students order by active desc, name asc")
    .all()
    .map(mapStudent);
  const classStudents = db
    .prepare("select * from class_students order by joined_at asc")
    .all()
    .map((row) => ({
      id: text(row.id),
      class_id: text(row.class_id),
      student_id: text(row.student_id),
      joined_at: text(row.joined_at),
      left_at: nullableText(row.left_at),
    }));
  const categories = db
    .prepare("select * from answer_categories order by sort_order asc, name asc")
    .all()
    .map(mapCategory);

  return { classes, students, classStudents, categories };
}

export function fetchTreeSets(): TreeSet[] {
  return getDb()
    .prepare(
      `select id, title, category_id, student_id, class_id, status, answer_date, worksheet_number
         from answer_sets
        where deleted_at is null
        order by created_at desc
        limit 2000`,
    )
    .all()
    .map((row) => ({
      id: text(row.id),
      title: text(row.title),
      category_id: nullableText(row.category_id),
      student_id: nullableText(row.student_id),
      class_id: nullableText(row.class_id),
      status: row.status === "completed" ? "completed" : "incomplete",
      answer_date: nullableText(row.answer_date),
      worksheet_number: nullableText(row.worksheet_number),
    }));
}

/* ─────────────────────────── 전역 검색 ─────────────────────────── */

export interface ListParams {
  query?: string;
  categoryId?: string | null;
  classId?: string | null;
  studentId?: string | null;
  status?: "active" | "trash" | "all" | AnswerStatus;
  sort?: SortKey;
  limit?: number;
}

export function listAnswerSets(params: ListParams): AnswerSetSummary[] {
  const status = params.status ?? "active";
  const where: string[] = [];
  const values: Array<string | number> = [];

  if (status === "trash") where.push("a.deleted_at is not null");
  else if (status === "active") where.push("a.deleted_at is null");
  else if (status === "completed") {
    where.push("a.deleted_at is null and a.status = 'completed'");
  } else if (status === "incomplete") {
    where.push("a.deleted_at is null and a.status = 'incomplete'");
  }

  if (params.categoryId) {
    where.push("a.category_id = ?");
    values.push(params.categoryId);
  }
  if (params.classId) {
    where.push("a.class_id = ?");
    values.push(params.classId);
  }
  if (params.studentId) {
    where.push("a.student_id = ?");
    values.push(params.studentId);
  }

  const term = params.query?.trim();
  if (term) {
    const like = `%${term}%`;
    where.push(
      `(a.title like ?
        or coalesce(a.worksheet_name, '') like ?
        or coalesce(a.worksheet_number, '') like ?
        or coalesce(a.chapter, '') like ?
        or coalesce(a.memo, '') like ?
        or coalesce(s.name, '') like ?
        or coalesce(k.name, '') like ?
        or coalesce(c.name, '') like ?
        or coalesce(a.answer_date, '') like ?)`,
    );
    values.push(like, like, like, like, like, like, like, like, like);
  }

  let order: string;
  switch (params.sort) {
    case "oldest":
      order = "a.created_at asc";
      break;
    case "title":
      order = "a.title asc";
      break;
    case "number":
      order = "coalesce(a.worksheet_number, '') asc";
      break;
    case "date":
      order = "case when a.answer_date is null then 1 else 0 end asc, a.answer_date desc";
      break;
    case "date_asc":
      order = "case when a.answer_date is null then 1 else 0 end asc, a.answer_date asc";
      break;
    case "manual":
      order = "a.sort_order asc, a.created_at desc";
      break;
    default:
      order = "a.created_at desc";
      break;
  }
  const orderBy =
    status === "trash"
      ? `case when a.deleted_at is null then 1 else 0 end asc, a.deleted_at desc, ${order}`
      : order;

  const limit = Math.min(Math.max(Number(params.limit ?? 300), 1), 1000);

  const sql = `
    select a.*,
           c.name as category_name,
           s.name as student_name,
           k.name as class_name,
           (select count(*) from answer_files f where f.answer_set_id = a.id) as file_count
      from answer_sets a
      left join answer_categories c on c.id = a.category_id
      left join students s         on s.id = a.student_id
      left join classes k          on k.id = a.class_id
     ${where.length > 0 ? `where ${where.join(" and ")}` : ""}
     order by ${orderBy}
     limit ${limit}`;

  return getDb().prepare(sql).all(...values).map(mapSummary);
}

/* ─────────────────────────── 답지 묶음 ─────────────────────────── */

export function createAnswerSet(input: AnswerSetInput): AnswerSetRow {
  const title = input.title?.trim();
  if (!title) throw new ApiError("답지 제목을 입력해 주세요.", "TITLE_REQUIRED");
  if (title.length > 200) throw new ApiError("제목이 너무 깁니다. (200자 이내)", "TITLE_TOO_LONG");

  const id = randomId();
  const stamp = now();
  const maxOrder = getDb()
    .prepare("select max(sort_order) as value from answer_sets")
    .get() as { value?: number | null } | undefined;
  const sortOrder = Number(maxOrder?.value ?? 0) + 10;
  getDb()
    .prepare(
      `insert into answer_sets
         (id, title, category_id, student_id, class_id, answer_date,
          worksheet_name, worksheet_number, chapter, status, memo, sort_order, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'incomplete', ?, ?, ?, ?)`,
    )
    .run(
      id,
      title,
      input.category_id ?? null,
      input.student_id ?? null,
      input.class_id ?? null,
      input.answer_date ?? null,
      input.worksheet_name ?? null,
      input.worksheet_number ?? null,
      input.chapter ?? null,
      input.memo ?? null,
      sortOrder,
      stamp,
      stamp,
    );

  return getAnswerSetDetail(id);
}

export function getAnswerSetDetail(id: string): AnswerSetSummary {
  const row = getDb()
    .prepare(
      `select a.*,
              c.name as category_name,
              s.name as student_name,
              k.name as class_name,
              (select count(*) from answer_files f where f.answer_set_id = a.id) as file_count
         from answer_sets a
         left join answer_categories c on c.id = a.category_id
         left join students s         on s.id = a.student_id
         left join classes k          on k.id = a.class_id
        where a.id = ?`,
    )
    .get(id);

  if (!row) throw new ApiError("대상 답지를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.", "SET_NOT_FOUND", 404);
  return mapSummary(row as Row);
}

export function updateAnswerSet(
  id: string,
  patch: Partial<AnswerSetInput> & { status?: AnswerStatus },
): AnswerSetRow {
  const assignments: string[] = [];
  const values: Array<string | null> = [];

  for (const key of Object.keys(patch) as Array<keyof typeof patch>) {
    if (key === "status") {
      const status = patch.status;
      if (status !== "incomplete" && status !== "completed") continue;
      assignments.push("status = ?");
      values.push(status);
      continue;
    }
    if (!SET_COLUMNS.has(key as keyof AnswerSetInput)) continue;
    const value = patch[key as keyof AnswerSetInput];
    assignments.push(`${key} = ?`);
    values.push(typeof value === "string" ? value.trim() || null : value ?? null);
  }

  if (assignments.length > 0) {
    assignments.push("updated_at = ?");
    values.push(now());
    getDb()
      .prepare(`update answer_sets set ${assignments.join(", ")} where id = ?`)
      .run(...values, id);
  }

  return getAnswerSetDetail(id);
}

export function setAnswerSetStatus(id: string, status: AnswerStatus): void {
  getDb()
    .prepare("update answer_sets set status = ?, updated_at = ? where id = ?")
    .run(status, now(), id);
}

export function moveToTrash(id: string): void {
  getDb()
    .prepare("update answer_sets set deleted_at = ?, updated_at = ? where id = ?")
    .run(now(), now(), id);
}

export function restoreFromTrash(id: string): void {
  getDb()
    .prepare("update answer_sets set deleted_at = null, updated_at = ? where id = ?")
    .run(now(), id);
}

/** 저장된 파일을 지운다. 지우지 못한 경로만 돌려준다(없는 파일은 성공으로 본다). */
function removeStoredFiles(paths: string[]): string[] {
  const failed: string[] = [];
  for (const storedPath of paths.filter(Boolean)) {
    const target = resolveStoredPath(storedPath.split("/"));
    if (!target) {
      failed.push(storedPath);
      continue;
    }
    try {
      fs.unlinkSync(target);
    } catch (caught) {
      const code = (caught as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") failed.push(storedPath);
    }
  }
  return failed;
}

/**
 * 영구 삭제: 원본/썸네일 파일을 먼저 지우고, 모두 지웠을 때만 DB 기록을 지운다.
 * 일부 파일을 지우지 못하면 기록을 남겨 두어 다시 시도할 수 있게 한다.
 */
export function deleteAnswerSetPermanently(id: string): void {
  const db = getDb();
  const files = db
    .prepare("select * from answer_files where answer_set_id = ?")
    .all(id)
    .map(mapFile);

  const paths = files
    .flatMap((file) => [file.storage_path, file.thumbnail_path])
    .filter((value): value is string => Boolean(value));

  const failed = removeStoredFiles(paths);
  if (failed.length > 0) {
    throw new ApiError(
      `저장 폴더에서 파일 ${failed.length}개를 지우지 못했습니다. 잠시 후 다시 시도해 주세요. (기록은 유지됨)`,
      "FILE_DELETE_FAILED",
      409,
    );
  }

  db.exec("begin");
  try {
    db.prepare("delete from answer_files where answer_set_id = ?").run(id);
    db.prepare("delete from answer_sets where id = ?").run(id);
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }
}

/* ─────────────────────────── 여러 답지 한꺼번에 ─────────────────────────── */

export const MAX_BATCH_SETS = 500;

function uniqueSetIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return Array.from(
    new Set(input.filter((id): id is string => typeof id === "string" && id.length > 0)),
  ).slice(0, MAX_BATCH_SETS);
}

export function setAnswerSetsStatus(input: unknown, status: AnswerStatus): BatchResult {
  if (status !== "completed" && status !== "incomplete") {
    throw new ApiError("완료 상태 값이 올바르지 않습니다.", "BAD_STATUS");
  }
  const ids = uniqueSetIds(input);
  if (ids.length === 0) throw new ApiError("변경할 답지를 선택해 주세요.", "NO_SELECTION");

  const db = getDb();
  const statement = db.prepare("update answer_sets set status = ?, updated_at = ? where id = ?");
  const stamp = now();
  let done = 0;

  db.exec("begin");
  try {
    for (const id of ids) {
      const result = statement.run(status, stamp, id);
      done += Number(result.changes ?? 0);
    }
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }

  return { done, failed: [] };
}

export function moveAnswerSetsToTrash(input: unknown): BatchResult {
  const ids = uniqueSetIds(input);
  if (ids.length === 0) throw new ApiError("이동할 답지를 선택해 주세요.", "NO_SELECTION");

  const db = getDb();
  const statement = db.prepare(
    "update answer_sets set deleted_at = ?, updated_at = ? where id = ? and deleted_at is null",
  );
  const stamp = now();
  let done = 0;

  db.exec("begin");
  try {
    for (const id of ids) {
      const result = statement.run(stamp, stamp, id);
      done += Number(result.changes ?? 0);
    }
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }

  return { done, failed: [] };
}

export function restoreAnswerSets(input: unknown): BatchResult {
  const ids = uniqueSetIds(input);
  if (ids.length === 0) throw new ApiError("복구할 답지를 선택해 주세요.", "NO_SELECTION");

  const db = getDb();
  const statement = db.prepare(
    "update answer_sets set deleted_at = null, updated_at = ? where id = ? and deleted_at is not null",
  );
  const stamp = now();
  let done = 0;

  db.exec("begin");
  try {
    for (const id of ids) {
      const result = statement.run(stamp, id);
      done += Number(result.changes ?? 0);
    }
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }

  return { done, failed: [] };
}

export function deleteAnswerSetsPermanently(input: unknown): BatchResult {
  const ids = uniqueSetIds(input);
  if (ids.length === 0) throw new ApiError("삭제할 답지를 선택해 주세요.", "NO_SELECTION");

  const failed: BatchResult["failed"] = [];
  let done = 0;

  for (const id of ids) {
    try {
      deleteAnswerSetPermanently(id);
      done += 1;
    } catch (caught) {
      failed.push({
        id,
        message: caught instanceof Error ? caught.message : "삭제하지 못했습니다.",
      });
    }
  }

  return { done, failed };
}

/** 끌어서 놓은 순서를 저장한다. 전달한 답지에만 새 순서를 매긴다. */
export function reorderAnswerSets(input: unknown): BatchResult {
  const ids = uniqueSetIds(input);
  if (ids.length === 0) throw new ApiError("순서를 바꿀 답지가 없습니다.", "NO_SELECTION");

  const db = getDb();
  const statement = db.prepare("update answer_sets set sort_order = ? where id = ?");
  let done = 0;

  db.exec("begin");
  try {
    ids.forEach((id, index) => {
      const result = statement.run((index + 1) * 10, id);
      done += Number(result.changes ?? 0);
    });
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }

  return { done, failed: [] };
}

/** 휴지통에 들어온 지 `days`일이 지난 답지를 파일까지 지운다. */
export function purgeExpiredTrash(days = 30): BatchResult & { cutoff: string } {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const rows = getDb()
    .prepare("select id from answer_sets where deleted_at is not null and deleted_at <= ?")
    .all(cutoff)
    .map((row) => text((row as Row).id));

  const failed: BatchResult["failed"] = [];
  let done = 0;
  for (const id of rows) {
    try {
      deleteAnswerSetPermanently(id);
      done += 1;
    } catch (caught) {
      failed.push({
        id,
        message: caught instanceof Error ? caught.message : "자동 삭제하지 못했습니다.",
      });
    }
  }

  return { done, failed, cutoff };
}

/* ─────────────────────────── 파일 ─────────────────────────── */

export function listFiles(answerSetId: string): AnswerFileRow[] {
  return getDb()
    .prepare("select * from answer_files where answer_set_id = ? order by sort_order asc, created_at asc")
    .all(answerSetId)
    .map(mapFile);
}

export function insertFileRow(row: Omit<AnswerFileRow, "created_at">): AnswerFileRow {
  const existing = getDb()
    .prepare("select id from answer_files where storage_path = ?")
    .get(row.storage_path);
  if (existing) {
    throw new ApiError("같은 파일이 이미 등록되어 있습니다.", "FILE_DUPLICATE", 409);
  }

  getDb()
    .prepare(
      `insert into answer_files
         (id, answer_set_id, original_filename, storage_path, mime_type,
          file_size, sort_order, page_count, thumbnail_path, checksum, created_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      row.id,
      row.answer_set_id,
      row.original_filename,
      row.storage_path,
      row.mime_type,
      row.file_size,
      row.sort_order,
      row.page_count ?? null,
      row.thumbnail_path ?? null,
      row.checksum ?? null,
      now(),
    );

  const saved = getDb().prepare("select * from answer_files where id = ?").get(row.id);
  return mapFile(saved as Row);
}

export function deleteFileRow(fileId: string): void {
  const db = getDb();
  const row = db.prepare("select * from answer_files where id = ?").get(fileId);
  if (!row) return;

  const file = mapFile(row as Row);
  const paths = [file.storage_path, file.thumbnail_path].filter(
    (value): value is string => Boolean(value),
  );

  const failed = removeStoredFiles(paths);
  if (failed.length > 0) {
    throw new ApiError(
      "저장 폴더에서 파일을 지우지 못했습니다. 잠시 후 다시 시도해 주세요.",
      "FILE_DELETE_FAILED",
      409,
    );
  }

  db.prepare("delete from answer_files where id = ?").run(fileId);
}

export function updateFileOrders(updates: Array<{ id: string; sort_order: number }>): void {
  const db = getDb();
  const statement = db.prepare("update answer_files set sort_order = ? where id = ?");
  db.exec("begin");
  try {
    for (const update of updates) statement.run(update.sort_order, update.id);
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }
}

/* ─────────────────────────── 반 ─────────────────────────── */

function nextSortOrder(table: "classes" | "answer_categories"): number {
  const row = getDb()
    .prepare(`select sort_order from ${table} order by sort_order desc limit 1`)
    .get();
  return Number((row as Row | undefined)?.sort_order ?? 0) + 10;
}

export function createClass(name: string): ClassRow {
  const trimmed = name.trim();
  if (!trimmed) throw new ApiError("반 이름을 입력해 주세요.", "NAME_REQUIRED");

  const id = randomId();
  getDb()
    .prepare("insert into classes (id, name, sort_order, created_at) values (?, ?, ?, ?)")
    .run(id, trimmed, nextSortOrder("classes"), now());

  return mapClass(getDb().prepare("select * from classes where id = ?").get(id) as Row);
}

export function renameClass(id: string, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) throw new ApiError("반 이름을 입력해 주세요.", "NAME_REQUIRED");
  getDb().prepare("update classes set name = ? where id = ?").run(trimmed, id);
}

export function setClassArchived(id: string, archived: boolean): void {
  getDb()
    .prepare("update classes set archived_at = ? where id = ?")
    .run(archived ? now() : null, id);
}

export function deleteClass(id: string): void {
  const db = getDb();
  const members = db
    .prepare("select count(*) as count from class_students where class_id = ? and left_at is null")
    .get(id);
  const sets = db.prepare("select count(*) as count from answer_sets where class_id = ?").get(id);

  if (Number((members as Row).count ?? 0) > 0 || Number((sets as Row).count ?? 0) > 0) {
    throw new ApiError(
      "이 반에 소속 학생이나 답지가 있어 삭제할 수 없습니다. 보관 처리하거나 학생을 먼저 이동해 주세요.",
      "CLASS_IN_USE",
      409,
    );
  }

  db.prepare("delete from classes where id = ?").run(id);
}

/* ─────────────────────────── 학생 ─────────────────────────── */

export function createStudent(input: {
  name: string;
  memo?: string | null;
  classId?: string | null;
}): StudentRow {
  const trimmed = input.name.trim();
  if (!trimmed) throw new ApiError("학생 이름을 입력해 주세요.", "NAME_REQUIRED");

  const id = randomId();
  const stamp = now();
  getDb()
    .prepare(
      "insert into students (id, name, memo, active, created_at, updated_at) values (?, ?, ?, 1, ?, ?)",
    )
    .run(id, trimmed, input.memo ?? null, stamp, stamp);

  if (input.classId) setStudentClass(id, input.classId);

  return mapStudent(getDb().prepare("select * from students where id = ?").get(id) as Row);
}

export function updateStudent(
  id: string,
  patch: { name?: string; memo?: string | null; active?: boolean },
): void {
  const assignments: string[] = [];
  const values: Array<string | number | null> = [];

  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed) throw new ApiError("학생 이름을 입력해 주세요.", "NAME_REQUIRED");
    assignments.push("name = ?");
    values.push(trimmed);
  }
  if (patch.memo !== undefined) {
    assignments.push("memo = ?");
    values.push(patch.memo || null);
  }
  if (patch.active !== undefined) {
    assignments.push("active = ?");
    values.push(patch.active ? 1 : 0);
  }

  if (assignments.length === 0) return;

  assignments.push("updated_at = ?");
  values.push(now());
  getDb()
    .prepare(`update students set ${assignments.join(", ")} where id = ?`)
    .run(...values, id);
}

/** 반 이동: 기존 소속을 닫고(left_at) 새 소속을 만든다. 과거 답지의 class_id 는 건드리지 않는다. */
export function setStudentClass(studentId: string, classId: string | null): void {
  const db = getDb();
  db.exec("begin");
  try {
    db.prepare("update class_students set left_at = ? where student_id = ? and left_at is null")
      .run(now(), studentId);
    if (classId) {
      db.prepare(
        "insert into class_students (id, class_id, student_id, joined_at) values (?, ?, ?, ?)",
      ).run(randomId(), classId, studentId, now());
    }
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }
}

export function deleteStudent(id: string): void {
  const db = getDb();
  const row = db.prepare("select count(*) as count from answer_sets where student_id = ?").get(id);
  if (Number((row as Row).count ?? 0) > 0) {
    throw new ApiError(
      "이 학생의 답지가 남아 있어 삭제할 수 없습니다. 비활성화하거나 답지를 먼저 정리해 주세요.",
      "STUDENT_IN_USE",
      409,
    );
  }

  db.exec("begin");
  try {
    db.prepare("delete from class_students where student_id = ?").run(id);
    db.prepare("delete from students where id = ?").run(id);
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }
}

/* ─────────────────────────── 카테고리 ─────────────────────────── */

export function createCategory(name: string): CategoryRow {
  const trimmed = name.trim();
  if (!trimmed) throw new ApiError("카테고리 이름을 입력해 주세요.", "NAME_REQUIRED");

  const id = randomId();
  getDb()
    .prepare("insert into answer_categories (id, name, sort_order, created_at) values (?, ?, ?, ?)")
    .run(id, trimmed, nextSortOrder("answer_categories"), now());

  return mapCategory(
    getDb().prepare("select * from answer_categories where id = ?").get(id) as Row,
  );
}

export function updateCategory(id: string, patch: { name?: string }): void {
  if (patch.name === undefined) return;
  const trimmed = patch.name.trim();
  if (!trimmed) throw new ApiError("카테고리 이름을 입력해 주세요.", "NAME_REQUIRED");
  getDb().prepare("update answer_categories set name = ? where id = ?").run(trimmed, id);
}

export function setCategoryArchived(id: string, archived: boolean): void {
  getDb()
    .prepare("update answer_categories set archived_at = ? where id = ?")
    .run(archived ? now() : null, id);
}

export function updateCategoryOrders(updates: Array<{ id: string; sort_order: number }>): void {
  const db = getDb();
  const statement = db.prepare("update answer_categories set sort_order = ? where id = ?");
  db.exec("begin");
  try {
    for (const update of updates) statement.run(update.sort_order, update.id);
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }
}

/** 카테고리 삭제: 연결된 답지는 반드시 다른 카테고리로 재분류한 뒤 삭제한다(자료 보존). */
export function deleteCategory(id: string, reassignTo: string | null): void {
  const db = getDb();
  const row = db.prepare("select count(*) as count from answer_sets where category_id = ?").get(id);
  const attached = Number((row as Row).count ?? 0);

  if (attached > 0) {
    if (!reassignTo) {
      throw new ApiError(
        "이 카테고리에 답지가 있어 삭제할 수 없습니다. 이동할 카테고리를 선택해 주세요.",
        "CATEGORY_IN_USE",
        409,
      );
    }
    if (reassignTo === id) {
      throw new ApiError("같은 카테고리로는 이동할 수 없습니다.", "CATEGORY_SAME", 400);
    }
  }

  db.exec("begin");
  try {
    if (attached > 0 && reassignTo) {
      db.prepare("update answer_sets set category_id = ?, updated_at = ? where category_id = ?")
        .run(reassignTo, now(), id);
    }
    db.prepare("delete from answer_categories where id = ?").run(id);
    db.exec("commit");
  } catch (caught) {
    db.exec("rollback");
    throw caught;
  }
}

export function seedDefaultCategories(): void {
  ensureDefaultCategories();
}

/* ─────────────────────────── 학습 현황 대시보드 ─────────────────────────── */

/**
 * 완료 표시(status)를 기준으로 전체·반별·학생별·카테고리별 현황을 집계한다.
 * 휴지통에 있는 답지는 학습 현황에서 제외한다.
 */
export function getDashboardStats(): DashboardStats {
  const db = getDb();

  const totalsRow = db
    .prepare(
      `select count(*) as sets,
              coalesce(sum(case when status = 'completed' then 1 else 0 end), 0) as completed
         from answer_sets
        where deleted_at is null`,
    )
    .get() as Row;

  const countsRow = db
    .prepare(
      `select (select count(*) from students where active = 1) as students,
              (select count(*) from classes where archived_at is null) as classes,
              (select count(*) from answer_categories where archived_at is null) as categories,
              (select count(*) from answer_files) as files,
              (select coalesce(sum(file_size), 0) from answer_files) as bytes,
              (select count(*) from answer_sets where deleted_at is not null) as trash`,
    )
    .get() as Row;

  const classes = db
    .prepare(
      `select c.id,
              c.name,
              (select count(*) from class_students cs
                where cs.class_id = c.id and cs.left_at is null) as student_count,
              count(a.id) as total,
              coalesce(sum(case when a.status = 'completed' then 1 else 0 end), 0) as completed
         from classes c
         left join answer_sets a on a.class_id = c.id and a.deleted_at is null
        where c.archived_at is null
        group by c.id
        order by c.sort_order asc, c.name asc`,
    )
    .all()
    .map((row) => {
      const total = Number(row.total ?? 0);
      const completed = Number(row.completed ?? 0);
      return {
        id: text(row.id),
        name: text(row.name),
        studentCount: Number(row.student_count ?? 0),
        total,
        completed,
        incomplete: Math.max(0, total - completed),
      };
    });

  const students = db
    .prepare(
      `select s.id,
              s.name,
              s.active,
              cs.class_id as class_id,
              k.name as class_name,
              count(a.id) as total,
              coalesce(sum(case when a.status = 'completed' then 1 else 0 end), 0) as completed
         from students s
         left join class_students cs on cs.student_id = s.id and cs.left_at is null
         left join classes k on k.id = cs.class_id
         left join answer_sets a on a.student_id = s.id and a.deleted_at is null
        group by s.id`,
    )
    .all()
    .map((row) => {
      const total = Number(row.total ?? 0);
      const completed = Number(row.completed ?? 0);
      return {
        id: text(row.id),
        name: text(row.name),
        classId: nullableText(row.class_id),
        className: nullableText(row.class_name),
        active: Number(row.active ?? 1) === 1,
        total,
        completed,
        incomplete: Math.max(0, total - completed),
      };
    })
    .filter((student) => student.active || student.total > 0)
    .sort(
      (a, b) =>
        b.incomplete - a.incomplete ||
        b.total - a.total ||
        a.name.localeCompare(b.name, "ko"),
    );

  const categories = db
    .prepare(
      `select c.id,
              c.name,
              count(a.id) as total,
              coalesce(sum(case when a.status = 'completed' then 1 else 0 end), 0) as completed
         from answer_categories c
         left join answer_sets a on a.category_id = c.id and a.deleted_at is null
        where c.archived_at is null
        group by c.id
        order by c.sort_order asc, c.name asc`,
    )
    .all()
    .map((row) => ({
      id: text(row.id),
      name: text(row.name),
      total: Number(row.total ?? 0),
      completed: Number(row.completed ?? 0),
    }));

  const recent = db
    .prepare(
      `select a.id, a.title, a.updated_at, s.name as student_name, k.name as class_name
         from answer_sets a
         left join students s on s.id = a.student_id
         left join classes k on k.id = a.class_id
        where a.deleted_at is null and a.status = 'completed'
        order by a.updated_at desc
        limit 6`,
    )
    .all()
    .map((row) => ({
      id: text(row.id),
      title: text(row.title),
      studentName: nullableText(row.student_name),
      className: nullableText(row.class_name),
      updatedAt: text(row.updated_at),
    }));

  const sets = Number(totalsRow.sets ?? 0);
  const completed = Number(totalsRow.completed ?? 0);

  return {
    totals: {
      sets,
      completed,
      incomplete: Math.max(0, sets - completed),
      students: Number(countsRow.students ?? 0),
      classes: Number(countsRow.classes ?? 0),
      categories: Number(countsRow.categories ?? 0),
      files: Number(countsRow.files ?? 0),
      bytes: Number(countsRow.bytes ?? 0),
      trash: Number(countsRow.trash ?? 0),
    },
    classes,
    students,
    categories,
    recent,
  };
}

/* ─────────────────────────── 저장소 통계/내보내기 ─────────────────────────── */

export function getStorageStats(): { sets: number; files: number; bytes: number } {
  const db = getDb();
  const sets = db
    .prepare("select count(*) as count from answer_sets where deleted_at is null")
    .get();
  const files = db
    .prepare("select count(*) as count, coalesce(sum(file_size), 0) as bytes from answer_files")
    .get();

  return {
    sets: Number((sets as Row).count ?? 0),
    files: Number((files as Row).count ?? 0),
    bytes: Number((files as Row).bytes ?? 0),
  };
}

/** 메타데이터 백업용 JSON. 실제 사진/PDF는 `data/files` 폴더에 그대로 들어 있다. */
export function exportLibraryJson(): Record<string, unknown> {
  const db = getDb();
  const all = (table: string) =>
    db.prepare(`select * from ${table}`).all().map((row) => ({ ...row }));

  return {
    app: "math-answer-library",
    version: 2,
    exportedAt: now(),
    classes: all("classes"),
    students: all("students").map((row) => ({ ...row, active: Number(row.active) === 1 })),
    class_students: all("class_students"),
    answer_categories: all("answer_categories"),
    answer_sets: all("answer_sets"),
    answer_files: all("answer_files"),
  };
}
