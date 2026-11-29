import { DataError } from "@/lib/errors";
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

export interface ListParams {
  query?: string;
  categoryId?: string | null;
  classId?: string | null;
  studentId?: string | null;
  status?: "active" | "trash" | "all" | AnswerStatus;
  sort?: SortKey;
  limit?: number;
}

/**
 * 이 컴퓨터에서 도는 로컬 API(`/api/library`)를 호출한다.
 * 자료는 프로젝트 폴더의 `data` 안에만 저장된다.
 */
async function call<T>(action: string, payload?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload: payload ?? {} }),
      cache: "no-store",
    });
  } catch {
    throw new DataError({
      message: "로컬 저장 서버에 연결하지 못했습니다. 앱을 다시 시작한 뒤 시도해 주세요.",
      code: "OFFLINE",
    });
  }

  const body = (await response.json().catch(() => null)) as
    | { data?: T; error?: { message?: string; code?: string } }
    | null;

  if (!response.ok || body?.error) {
    throw new DataError(
      body?.error ?? {
        message: `요청을 처리하지 못했습니다. (${response.status})`,
        code: "HTTP_ERROR",
      },
    );
  }

  return body?.data as T;
}

/* ─────────────────────────── 카탈로그 조회 ─────────────────────────── */

export async function fetchCatalogs(): Promise<Catalogs> {
  return call<Catalogs>("catalogs.fetch");
}

export async function fetchTreeSets(): Promise<TreeSet[]> {
  return call<TreeSet[]>("tree.fetch");
}

/* ─────────────────────────── 전역 검색 ─────────────────────────── */

export async function listAnswerSets(params: ListParams): Promise<AnswerSetSummary[]> {
  return call<AnswerSetSummary[]>("sets.list", params);
}

/* ─────────────────────────── 답지 묶음 ─────────────────────────── */

export async function createAnswerSet(input: AnswerSetInput): Promise<AnswerSetRow> {
  return call<AnswerSetRow>("sets.create", input);
}

export async function getAnswerSetDetail(id: string): Promise<AnswerSetSummary> {
  return call<AnswerSetSummary>("sets.detail", { id });
}

export async function updateAnswerSet(
  id: string,
  patch: Partial<AnswerSetInput> & { status?: AnswerStatus },
): Promise<AnswerSetRow> {
  return call<AnswerSetRow>("sets.update", { ...patch, id });
}

export async function setAnswerSetStatus(id: string, status: AnswerStatus): Promise<void> {
  await call<true>("sets.status", { id, status });
}

export async function moveToTrash(id: string): Promise<void> {
  await call<true>("sets.trash", { id });
}

export async function restoreFromTrash(id: string): Promise<void> {
  await call<true>("sets.restore", { id });
}

/**
 * 영구 삭제: 원본/썸네일 파일을 먼저 지우고, 모두 지웠을 때만 기록을 지운다.
 * 일부 파일을 지우지 못하면 기록을 남겨 두어 재시도할 수 있게 한다.
 */
export async function deleteAnswerSetPermanently(id: string): Promise<void> {
  await call<true>("sets.purge", { id });
}

/* ─────────────────────────── 여러 답지 한꺼번에 ─────────────────────────── */

export async function setAnswerSetsStatus(
  ids: string[],
  status: AnswerStatus,
): Promise<BatchResult> {
  return call<BatchResult>("sets.statusMany", { ids, status });
}

export async function moveAnswerSetsToTrash(ids: string[]): Promise<BatchResult> {
  return call<BatchResult>("sets.trashMany", { ids });
}

export async function restoreAnswerSets(ids: string[]): Promise<BatchResult> {
  return call<BatchResult>("sets.restoreMany", { ids });
}

export async function deleteAnswerSetsPermanently(ids: string[]): Promise<BatchResult> {
  return call<BatchResult>("sets.purgeMany", { ids });
}

/** 끌어서 놓은 순서(앞에서부터)를 그대로 저장한다. */
export async function reorderAnswerSets(ids: string[]): Promise<BatchResult> {
  return call<BatchResult>("sets.reorder", { ids });
}

export async function purgeExpiredTrash(): Promise<BatchResult & { cutoff: string }> {
  return call<BatchResult & { cutoff: string }>("trash.purgeExpired");
}

/* ─────────────────────────── 파일 ─────────────────────────── */

export async function listFiles(answerSetId: string): Promise<AnswerFileRow[]> {
  return call<AnswerFileRow[]>("files.list", { answerSetId });
}

export async function insertFileRow(
  row: Omit<AnswerFileRow, "created_at">,
): Promise<AnswerFileRow> {
  return call<AnswerFileRow>("files.insert", { row });
}

export async function deleteFileRow(file: AnswerFileRow): Promise<void> {
  await call<true>("files.delete", { fileId: file.id });
}

export async function updateFileOrders(
  updates: Array<{ id: string; sort_order: number }>,
): Promise<void> {
  await call<true>("files.reorder", { updates });
}

/* ─────────────────────────── 반 ─────────────────────────── */

export async function createClass(name: string): Promise<ClassRow> {
  return call<ClassRow>("classes.create", { name });
}

export async function renameClass(id: string, name: string): Promise<void> {
  await call<true>("classes.rename", { id, name });
}

export async function setClassArchived(id: string, archived: boolean): Promise<void> {
  await call<true>("classes.archive", { id, archived });
}

export async function deleteClass(id: string): Promise<void> {
  await call<true>("classes.delete", { id });
}

/* ─────────────────────────── 학생 ─────────────────────────── */

export async function createStudent(input: {
  name: string;
  memo?: string | null;
  classId?: string | null;
}): Promise<StudentRow> {
  return call<StudentRow>("students.create", input);
}

export async function updateStudent(
  id: string,
  patch: { name?: string; memo?: string | null; active?: boolean },
): Promise<void> {
  await call<true>("students.update", { ...patch, id });
}

/** 반 이동: 기존 소속을 닫고 새 소속을 만든다. 과거 답지의 반 정보는 그대로 둔다. */
export async function setStudentClass(studentId: string, classId: string | null): Promise<void> {
  await call<true>("students.setClass", { studentId, classId });
}

export async function deleteStudent(id: string): Promise<void> {
  await call<true>("students.delete", { id });
}

/* ─────────────────────────── 카테고리 ─────────────────────────── */

export async function createCategory(name: string): Promise<CategoryRow> {
  return call<CategoryRow>("categories.create", { name });
}

export async function updateCategory(id: string, patch: { name?: string }): Promise<void> {
  await call<true>("categories.update", { id, name: patch.name ?? "" });
}

export async function setCategoryArchived(id: string, archived: boolean): Promise<void> {
  await call<true>("categories.archive", { id, archived });
}

export async function updateCategoryOrders(
  updates: Array<{ id: string; sort_order: number }>,
): Promise<void> {
  await call<true>("categories.reorder", { updates });
}

/** 카테고리 삭제: 연결된 답지는 반드시 다른 카테고리로 재분류한 뒤 삭제한다(자료 보존). */
export async function deleteCategory(id: string, reassignTo: string | null): Promise<void> {
  await call<true>("categories.delete", { id, reassignTo });
}

export async function seedDefaultCategories(): Promise<void> {
  await call<true>("categories.seed");
}

/* ─────────────────────────── 저장소 통계 ─────────────────────────── */

export async function getStorageStats(): Promise<{
  sets: number;
  files: number;
  bytes: number;
}> {
  return call<{ sets: number; files: number; bytes: number }>("stats.get");
}

/** 학습 현황 대시보드용 집계. */
export async function getDashboardStats(): Promise<DashboardStats> {
  return call<DashboardStats>("dashboard.get");
}

/** 메타데이터 백업용 JSON. 실제 파일은 `data/files` 폴더에 그대로 들어 있다. */
export async function exportLibraryJson(): Promise<Record<string, unknown>> {
  return call<Record<string, unknown>>("export.json");
}
