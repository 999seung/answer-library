import type { AnswerFileRow } from "@/lib/types";
import { ApiError } from "@/lib/server/errors";
import {
  createAnswerSet,
  createCategory,
  createClass,
  createStudent,
  deleteAnswerSetPermanently,
  deleteAnswerSetsPermanently,
  deleteCategory,
  deleteClass,
  deleteFileRow,
  deleteStudent,
  exportLibraryJson,
  fetchCatalogs,
  fetchTreeSets,
  getAnswerSetDetail,
  getDashboardStats,
  getStorageStats,
  insertFileRow,
  listAnswerSets,
  listFiles,
  moveAnswerSetsToTrash,
  moveToTrash,
  purgeExpiredTrash,
  renameClass,
  reorderAnswerSets,
  restoreAnswerSets,
  restoreFromTrash,
  seedDefaultCategories,
  setAnswerSetStatus,
  setAnswerSetsStatus,
  setCategoryArchived,
  setClassArchived,
  setStudentClass,
  updateAnswerSet,
  updateCategory,
  updateCategoryOrders,
  updateFileOrders,
  updateStudent,
  type ListParams,
} from "@/lib/server/library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Body {
  action?: string;
  payload?: Record<string, unknown>;
}

type Handler = (payload: never) => unknown;

/** 브라우저의 lib/api.ts 가 보내는 작업 이름 → 로컬 함수 */
const actions: Record<string, Handler> = {
  "catalogs.fetch": () => fetchCatalogs(),
  "tree.fetch": () => fetchTreeSets(),
  "sets.list": ((payload: ListParams) => listAnswerSets(payload)) as Handler,
  "sets.create": ((payload: Parameters<typeof createAnswerSet>[0]) =>
    createAnswerSet(payload)) as Handler,
  "sets.detail": ((payload: { id: string }) => getAnswerSetDetail(payload.id)) as Handler,
  "sets.update": ((payload: Parameters<typeof updateAnswerSet>[1] & { id: string }) => {
    const { id, ...patch } = payload;
    return updateAnswerSet(id, patch);
  }) as Handler,
  "sets.status": ((payload: { id: string; status: "incomplete" | "completed" }) => {
    setAnswerSetStatus(payload.id, payload.status);
    return true;
  }) as Handler,
  "sets.trash": ((payload: { id: string }) => {
    moveToTrash(payload.id);
    return true;
  }) as Handler,
  "sets.restore": ((payload: { id: string }) => {
    restoreFromTrash(payload.id);
    return true;
  }) as Handler,
  "sets.purge": ((payload: { id: string }) => {
    deleteAnswerSetPermanently(payload.id);
    return true;
  }) as Handler,
  "sets.statusMany": ((payload: { ids: unknown; status: "incomplete" | "completed" }) =>
    setAnswerSetsStatus(payload.ids, payload.status)) as Handler,
  "sets.trashMany": ((payload: { ids: unknown }) => moveAnswerSetsToTrash(payload.ids)) as Handler,
  "sets.restoreMany": ((payload: { ids: unknown }) => restoreAnswerSets(payload.ids)) as Handler,
  "sets.purgeMany": ((payload: { ids: unknown }) =>
    deleteAnswerSetsPermanently(payload.ids)) as Handler,
  "sets.reorder": ((payload: { ids: unknown }) => reorderAnswerSets(payload.ids)) as Handler,
  "trash.purgeExpired": () => purgeExpiredTrash(30),

  "files.list": ((payload: { answerSetId: string }) => listFiles(payload.answerSetId)) as Handler,
  "files.insert": ((payload: { row: Omit<AnswerFileRow, "created_at"> }) =>
    insertFileRow(payload.row)) as Handler,
  "files.delete": ((payload: { fileId: string }) => {
    deleteFileRow(payload.fileId);
    return true;
  }) as Handler,
  "files.reorder": ((payload: { updates: Array<{ id: string; sort_order: number }> }) => {
    updateFileOrders(payload.updates);
    return true;
  }) as Handler,

  "classes.create": ((payload: { name: string }) => createClass(payload.name)) as Handler,
  "classes.rename": ((payload: { id: string; name: string }) => {
    renameClass(payload.id, payload.name);
    return true;
  }) as Handler,
  "classes.archive": ((payload: { id: string; archived: boolean }) => {
    setClassArchived(payload.id, payload.archived);
    return true;
  }) as Handler,
  "classes.delete": ((payload: { id: string }) => {
    deleteClass(payload.id);
    return true;
  }) as Handler,

  "students.create": ((payload: Parameters<typeof createStudent>[0]) =>
    createStudent(payload)) as Handler,
  "students.update": ((payload: Parameters<typeof updateStudent>[1] & { id: string }) => {
    const { id, ...patch } = payload;
    updateStudent(id, patch);
    return true;
  }) as Handler,
  "students.setClass": ((payload: { studentId: string; classId: string | null }) => {
    setStudentClass(payload.studentId, payload.classId);
    return true;
  }) as Handler,
  "students.delete": ((payload: { id: string }) => {
    deleteStudent(payload.id);
    return true;
  }) as Handler,

  "categories.create": ((payload: { name: string }) => createCategory(payload.name)) as Handler,
  "categories.update": ((payload: { id: string; name: string }) => {
    updateCategory(payload.id, { name: payload.name });
    return true;
  }) as Handler,
  "categories.archive": ((payload: { id: string; archived: boolean }) => {
    setCategoryArchived(payload.id, payload.archived);
    return true;
  }) as Handler,
  "categories.reorder": ((payload: { updates: Array<{ id: string; sort_order: number }> }) => {
    updateCategoryOrders(payload.updates);
    return true;
  }) as Handler,
  "categories.delete": ((payload: { id: string; reassignTo: string | null }) => {
    deleteCategory(payload.id, payload.reassignTo);
    return true;
  }) as Handler,
  "categories.seed": () => {
    seedDefaultCategories();
    return true;
  },

  "stats.get": () => getStorageStats(),
  "dashboard.get": () => getDashboardStats(),
  "export.json": () => exportLibraryJson(),
};

function fail(message: string, code: string, status: number) {
  return Response.json({ error: { message, code } }, { status });
}

/* 휴지통 자동 정리: 서버가 살아 있는 동안 한 시간에 한 번만 확인한다. */
const TRASH_SWEEP_INTERVAL = 60 * 60 * 1000;
let lastTrashSweep = 0;

function sweepTrash(): void {
  const stamp = Date.now();
  if (stamp - lastTrashSweep < TRASH_SWEEP_INTERVAL) return;
  lastTrashSweep = stamp;
  try {
    const result = purgeExpiredTrash(30);
    if (result.done > 0) {
      console.log(`[library] 휴지통 자동 정리: ${result.done}개 삭제 (${result.cutoff} 이전)`);
    }
  } catch (caught) {
    console.error("[library] 휴지통 자동 정리 실패", caught);
  }
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return fail("요청을 읽지 못했습니다.", "BAD_REQUEST", 400);
  }

  sweepTrash();

  const action = body.action;
  const handler = action ? actions[action] : undefined;
  if (!handler) {
    return fail("알 수 없는 요청입니다.", "UNKNOWN_ACTION", 400);
  }

  try {
    const data = await handler((body.payload ?? {}) as never);
    return Response.json({ data });
  } catch (caught) {
    if (caught instanceof ApiError) {
      return fail(caught.message, caught.code, caught.status);
    }

    console.error(`[library] ${action} 실패`, caught);
    const message =
      caught instanceof Error && caught.message
        ? caught.message
        : "요청을 처리하지 못했습니다.";
    return fail(message, "APP_ERROR", 500);
  }
}
