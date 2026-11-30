"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { TopBar } from "@/components/TopBar";
import { Sidebar } from "@/components/Sidebar";
import { ListPanel } from "@/components/ListPanel";
import { Viewer } from "@/components/Viewer";
import { MemoPanel, type MemoHandle } from "@/components/MemoPanel";
import { AnswerSetDialog } from "@/components/AnswerSetDialog";
import { ManageDialog } from "@/components/ManageDialog";
import { DashboardDialog } from "@/components/DashboardDialog";
import { PrintDialog } from "@/components/PrintDialog";
import { Button, ConfirmDialog, Modal, Spinner, ToastProvider, useToast } from "@/components/ui";
import {
  deleteAnswerSetPermanently,
  deleteAnswerSetsPermanently,
  fetchCatalogs,
  fetchTreeSets,
  getAnswerSetDetail,
  listAnswerSets,
  listFiles,
  moveAnswerSetsToTrash,
  moveToTrash,
  reorderAnswerSets,
  restoreAnswerSets,
  restoreFromTrash,
  seedDefaultCategories,
  setAnswerSetStatus,
  setAnswerSetsStatus,
  updateFileOrders,
  type ListParams,
} from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { downloadAnswerSets } from "@/lib/download";
import type {
  AnswerFileRow,
  AnswerSetSummary,
  AnswerStatus,
  BatchResult,
  Catalogs,
  LibraryMode,
  SortKey,
  StatusFilter,
  TreeSet,
} from "@/lib/types";

const EMPTY_CATALOGS: Catalogs = {
  classes: [],
  students: [],
  classStudents: [],
  categories: [],
};

type ConfirmState =
  | { type: "trash"; set: AnswerSetSummary }
  | { type: "purge"; set: AnswerSetSummary }
  | { type: "trashMany"; ids: string[]; titles: string[] }
  | { type: "purgeMany"; ids: string[]; titles: string[] };

export function Workspace() {
  return (
    <ToastProvider>
      <WorkspaceInner />
    </ToastProvider>
  );
}

function WorkspaceInner() {
  const { toast } = useToast();

  const [catalogs, setCatalogs] = useState<Catalogs>(EMPTY_CATALOGS);
  const [treeSets, setTreeSets] = useState<TreeSet[]>([]);
  const [booted, setBooted] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const [mode, setMode] = useState<LibraryMode>({ kind: "all" });
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [list, setList] = useState<AnswerSetSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [trashCount, setTrashCount] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSet, setSelectedSet] = useState<AnswerSetSummary | null>(null);
  const [files, setFiles] = useState<AnswerFileRow[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [dialog, setDialog] = useState<{ mode: "create" | "edit" } | null>(null);
  const [manage, setManage] = useState<{ tab: "classes" | "students" | "categories" | "storage" } | null>(null);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [pendingSelect, setPendingSelect] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [viewerQueue, setViewerQueue] = useState<string[]>([]);
  const [sidePanel, setSidePanel] = useState<"files" | "memo" | null>(null);
  const [printIds, setPrintIds] = useState<string[] | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  const memoRef = useRef<MemoHandle | null>(null);

  const bump = useCallback(() => setVersion((value) => value + 1), []);

  const flushMemo = useCallback(async () => {
    try {
      await memoRef.current?.flush();
    } catch {
      /* 메모 저장 실패는 MemoPanel에서 표시한다. */
    }
  }, []);

  const handlePrint = useCallback(async () => {
    await flushMemo();
    window.print();
  }, [flushMemo]);

  /* ── 단축키 도움말 ── */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector("[role='dialog']")) return;
      if (event.key === "?" || (event.key === "/" && event.shiftKey)) {
        event.preventDefault();
        setHelpOpen(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  /* ── 검색 디바운스 ── */
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(queryInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  /* ── 카탈로그 + 트리 ── */
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [catalogData, tree] = await Promise.all([fetchCatalogs(), fetchTreeSets()]);
        if (!active) return;
        setCatalogs(catalogData);
        setTreeSets(tree);
        setBootError(null);
      } catch (caught) {
        if (!active) return;
        setBootError(friendlyError(caught));
      } finally {
        if (active) setBooted(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [version]);

  /* ── 휴지통 개수 ── */
  useEffect(() => {
    let active = true;
    listAnswerSets({ status: "trash", limit: 500 })
      .then((rows) => {
        if (active) setTrashCount(rows.length);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [version]);

  /* ── 목록 ── */
  const modeKey =
    mode.kind === "category" || mode.kind === "class" || mode.kind === "student"
      ? `${mode.kind}:${mode.id}`
      : mode.kind;

  useEffect(() => {
    let active = true;
    setListLoading(true);

    const params: ListParams = {
      query,
      sort,
      status: mode.kind === "trash" ? "trash" : statusFilter,
      limit: 300,
    };
    if (mode.kind === "category") params.categoryId = mode.id;
    if (mode.kind === "class") params.classId = mode.id;
    if (mode.kind === "student") params.studentId = mode.id;

    listAnswerSets(params)
      .then((rows) => {
        if (!active) return;
        setList(rows);
        setListError(null);
      })
      .catch((caught) => {
        if (!active) return;
        setListError(friendlyError(caught));
      })
      .finally(() => {
        if (active) setListLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, modeKey, query, sort, statusFilter, mode.kind]);

  /* ── 선택 항목 동기화 ── */
  useEffect(() => {
    if (!selectedId) return;
    const found = list.find((set) => set.id === selectedId);
    if (found) setSelectedSet(found);
  }, [list, selectedId]);

  /* ── 파일 ── */
  useEffect(() => {
    if (!selectedId) {
      setFiles([]);
      return;
    }
    let active = true;
    setFilesLoading(true);
    listFiles(selectedId)
      .then((rows) => {
        if (active) setFiles(rows);
      })
      .catch((caught) => {
        if (active) toast(friendlyError(caught), "error");
      })
      .finally(() => {
        if (active) setFilesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId, version, toast]);

  /* ── 등록 직후 자동 선택 ── */
  useEffect(() => {
    if (!pendingSelect) return;
    const found = list.find((set) => set.id === pendingSelect);
    if (found) {
      setSelectedId(found.id);
      setSelectedSet(found);
      setPendingSelect(null);
    }
  }, [list, pendingSelect]);

  /* ── 동작 ── */

  const selectMode = useCallback(
    async (next: LibraryMode) => {
      await flushMemo();
      setMode(next);
      setSelectedId(null);
      setSelectedSet(null);
      setFiles([]);
      setViewerQueue([]);
      setSidebarOpen(false);
    },
    [flushMemo],
  );

  const openSetById = useCallback(
    async (id: string) => {
      await flushMemo();
      // 여러 개를 이어서 열던 중이면 그 순서를 유지하고, 아니면 이 답지만 연다.
      setViewerQueue((prev) => (prev.includes(id) ? prev : [id]));
      const existing = list.find((set) => set.id === id);
      if (existing) {
        setSelectedId(id);
        setSelectedSet(existing);
        return;
      }
      try {
        const detail = await getAnswerSetDetail(id);
        setSelectedId(id);
        setSelectedSet(detail);
      } catch (caught) {
        toast(friendlyError(caught), "error");
      }
    },
    [flushMemo, list, toast],
  );

  const closeViewer = useCallback(async () => {
    await flushMemo();
    setSelectedId(null);
    setSelectedSet(null);
    setFiles([]);
    setViewerQueue([]);
    setSidePanel(null);
  }, [flushMemo]);

  async function toggleStatus() {
    if (!selectedSet) return;
    const previous = selectedSet;
    const next = previous.status === "completed" ? "incomplete" : "completed";

    setSelectedSet({ ...previous, status: next });
    setList((rows) => rows.map((row) => (row.id === previous.id ? { ...row, status: next } : row)));
    setTreeSets((rows) => rows.map((row) => (row.id === previous.id ? { ...row, status: next } : row)));

    try {
      await setAnswerSetStatus(previous.id, next);
      toast(
        next === "completed"
          ? "완료로 표시했습니다. 파일과 메모는 그대로 유지됩니다."
          : "완료를 취소했습니다.",
        "success",
      );
    } catch (caught) {
      setSelectedSet(previous);
      setList((rows) => rows.map((row) => (row.id === previous.id ? previous : row)));
      setTreeSets((rows) =>
        rows.map((row) => (row.id === previous.id ? { ...row, status: previous.status } : row)),
      );
      toast(friendlyError(caught), "error");
    }
  }

  async function reorderFile(fileId: string, direction: -1 | 1) {
    const index = files.findIndex((file) => file.id === fileId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= files.length) return;

    const previous = files;
    const next = [...files];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setFiles(next);

    try {
      await updateFileOrders(next.map((file, order) => ({ id: file.id, sort_order: order })));
    } catch (caught) {
      setFiles(previous);
      toast(friendlyError(caught), "error");
    }
  }

  async function handleTrash(set: AnswerSetSummary) {
    setBusy(true);
    try {
      await flushMemo();
      await moveToTrash(set.id);
      toast("휴지통으로 옮겼습니다. 파일은 그대로 보관됩니다.", "success");
      setConfirm(null);
      if (selectedId === set.id) {
        setSelectedId(null);
        setSelectedSet(null);
        setFiles([]);
      }
      bump();
    } catch (caught) {
      toast(friendlyError(caught), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(set: AnswerSetSummary) {
    try {
      await restoreFromTrash(set.id);
      toast("답지를 복구했습니다.", "success");
      if (mode.kind === "trash") bump();
      else bump();
    } catch (caught) {
      toast(friendlyError(caught), "error");
    }
  }

  async function handlePurge(set: AnswerSetSummary) {
    setBusy(true);
    try {
      await deleteAnswerSetPermanently(set.id);
      toast("답지와 첨부 파일을 영구 삭제했습니다.", "success");
      setConfirm(null);
      if (selectedId === set.id) {
        setSelectedId(null);
        setSelectedSet(null);
        setFiles([]);
      }
      bump();
    } catch (caught) {
      toast(friendlyError(caught), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSeedCategories() {
    setSeeding(true);
    try {
      await seedDefaultCategories();
      toast("기본 카테고리를 만들었습니다.", "success");
      bump();
    } catch (caught) {
      toast(friendlyError(caught), "error");
    } finally {
      setSeeding(false);
    }
  }

  /* ── 여러 답지 한꺼번에 ── */

  function batchToast(result: BatchResult, successText: string) {
    if (result.failed.length > 0) {
      toast(`${successText} · ${result.failed.length}개는 실패했습니다.`, "error");
    } else {
      toast(successText, "success");
    }
  }

  const handleStatusMany = useCallback(
    async (ids: string[], status: AnswerStatus) => {
      if (ids.length === 0) return;
      setBatchBusy(true);
      try {
        const result = await setAnswerSetsStatus(ids, status);
        batchToast(
          result,
          `${result.done}개 답지를 ${status === "completed" ? "완료" : "미완료"}로 바꿨습니다.`,
        );
        bump();
      } catch (caught) {
        toast(friendlyError(caught), "error");
      } finally {
        setBatchBusy(false);
      }
    },
    [bump, toast],
  );

  const handleTrashMany = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const titles = ids.map((id) => list.find((set) => set.id === id)?.title ?? "답지");
      setConfirm({ type: "trashMany", ids, titles });
    },
    [list],
  );

  const handlePurgeMany = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const titles = ids.map((id) => list.find((set) => set.id === id)?.title ?? "답지");
      setConfirm({ type: "purgeMany", ids, titles });
    },
    [list],
  );

  const handleRestoreMany = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      setBatchBusy(true);
      try {
        const result = await restoreAnswerSets(ids);
        batchToast(result, `${result.done}개 답지를 복구했습니다.`);
        bump();
      } catch (caught) {
        toast(friendlyError(caught), "error");
      } finally {
        setBatchBusy(false);
      }
    },
    [bump, toast],
  );

  const handleReorder = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      // 화면을 먼저 바꾸고 저장한다.
      setList((rows) => {
        const byId = new Map(rows.map((row) => [row.id, row]));
        return ids.map((id) => byId.get(id)).filter((row): row is AnswerSetSummary => Boolean(row));
      });
      try {
        await reorderAnswerSets(ids);
        bump();
      } catch (caught) {
        toast(friendlyError(caught), "error");
        bump();
      }
    },
    [bump, toast],
  );

  const handleOpenMany = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      await flushMemo();
      setViewerQueue(ids);
      await openSetById(ids[0]);
    },
    [flushMemo, openSetById],
  );

  const handlePrintIds = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setPrintIds(ids);
  }, []);

  async function handleConfirmBatch() {
    if (!confirm || (confirm.type !== "trashMany" && confirm.type !== "purgeMany")) return;
    const ids = confirm.ids;
    setBusy(true);
    try {
      if (confirm.type === "trashMany") {
        const result = await moveAnswerSetsToTrash(ids);
        batchToast(result, `${result.done}개 답지를 휴지통으로 옮겼습니다.`);
      } else {
        const result = await deleteAnswerSetsPermanently(ids);
        batchToast(result, `${result.done}개 답지를 영구 삭제했습니다.`);
      }
      if (selectedId && ids.includes(selectedId)) {
        setSelectedId(null);
        setSelectedSet(null);
        setFiles([]);
        setViewerQueue([]);
      }
      setConfirm(null);
      bump();
    } catch (caught) {
      toast(friendlyError(caught), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaved(setId: string) {
    setMode({ kind: "all" });
    setStatusFilter("all");
    setQuery("");
    setQueryInput("");
    setViewerQueue([setId]);
    setPendingSelect(setId);
    bump();
  }

  const view = useMemo(() => {
    if (mode.kind === "trash") {
      return { title: "휴지통", subtitle: undefined as string | undefined };
    }
    if (mode.kind === "category") {
      const category = catalogs.categories.find((item) => item.id === mode.id);
      return { title: category?.name ?? "카테고리", subtitle: "카테고리" };
    }
    if (mode.kind === "class") {
      const cls = catalogs.classes.find((item) => item.id === mode.id);
      return { title: cls?.name ?? "반", subtitle: "반" };
    }
    if (mode.kind === "student") {
      const student = catalogs.students.find((item) => item.id === mode.id);
      const link = catalogs.classStudents.find((item) => item.student_id === mode.id && !item.left_at);
      const cls = link ? catalogs.classes.find((item) => item.id === link.class_id) : null;
      return {
        title: student?.name ?? "학생",
        subtitle: cls ? `${cls.name} · 학생` : "학생",
      };
    }
    return { title: query ? "검색 결과" : "전체 답지", subtitle: query ? "전체 답지" : undefined };
  }, [mode, catalogs, query]);

  const handleDownload = useCallback(
    (setIds: string[]) => {
      if (setIds.length === 0) return;
      downloadAnswerSets({ setIds, title: view.title });
      toast(`ZIP 다운로드를 시작합니다 · 답지 ${setIds.length}개`, "success");
    },
    [toast, view.title],
  );

  const defaults = useMemo(() => {
    if (mode.kind === "category") {
      return { categoryId: mode.id, classId: null, studentId: null };
    }
    if (mode.kind === "class") {
      return { categoryId: null, classId: mode.id, studentId: null };
    }
    if (mode.kind === "student") {
      const link = catalogs.classStudents.find((item) => item.student_id === mode.id && !item.left_at);
      return { categoryId: null, classId: link?.class_id ?? null, studentId: mode.id };
    }
    return { categoryId: null, classId: null, studentId: null };
  }, [mode, catalogs.classStudents]);

  const queueIndex = selectedId ? viewerQueue.indexOf(selectedId) : -1;
  const queuePosition =
    queueIndex >= 0 && viewerQueue.length > 1
      ? { index: queueIndex, total: viewerQueue.length }
      : null;

  const confirmIsMany = confirm?.type === "trashMany" || confirm?.type === "purgeMany";
  const confirmIsPurge = confirm?.type === "purge" || confirm?.type === "purgeMany";

  if (!booted) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-canvas">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/25">
          <Icon name="book" className="h-6 w-6" />
        </div>
        <div className="flex items-center gap-2 text-[13px] text-muted">
          <Spinner /> 답지함을 여는 중…
        </div>
      </div>
    );
  }

  return (
    <div className="print-root flex h-dvh flex-col overflow-hidden">
      <TopBar
        query={queryInput}
        onQueryChange={setQueryInput}
        onAdd={() => setDialog({ mode: "create" })}
        onOpenSidebar={() => setSidebarOpen(true)}
        onManage={() => setManage({ tab: "classes" })}
        onOpenDashboard={() => setDashboardOpen(true)}
      />

      {bootError ? (
        <div className="print-hide flex flex-wrap items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-2 text-[12.5px] text-red-700">
          <Icon name="alert" className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{bootError}</span>
          <button
            type="button"
            onClick={bump}
            className="shrink-0 font-semibold underline underline-offset-2"
          >
            다시 시도
          </button>
        </div>
      ) : null}

      <div className="print-body flex min-h-0 flex-1">
        <aside className="print-hide hidden w-[268px] shrink-0 border-r border-line lg:block">
          <Sidebar
            catalogs={catalogs}
            treeSets={treeSets}
            mode={mode}
            selectedSetId={selectedId}
            trashCount={trashCount}
            onSelectMode={(next) => void selectMode(next)}
            onSelectSet={(id) => void openSetById(id)}
            onAddCategory={() => setManage({ tab: "categories" })}
            onAddClass={() => setManage({ tab: "classes" })}
            onManage={() => setManage({ tab: "classes" })}
            onOpenDashboard={() => setDashboardOpen(true)}
          />
        </aside>

        {sidebarOpen ? (
          <div className="print-hide fixed inset-0 z-40 lg:hidden">
            <div
              className="animate-fade absolute inset-0 bg-slate-900/45 backdrop-blur-[1px]"
              onClick={() => setSidebarOpen(false)}
              aria-hidden
            />
            <div className="animate-fade absolute inset-y-0 left-0 w-[86%] max-w-[300px] bg-white shadow-2xl">
              <Sidebar
                catalogs={catalogs}
                treeSets={treeSets}
                mode={mode}
                selectedSetId={selectedId}
                trashCount={trashCount}
                onSelectMode={(next) => void selectMode(next)}
                onSelectSet={(id) => void openSetById(id)}
                onAddCategory={() => {
                  setSidebarOpen(false);
                  setManage({ tab: "categories" });
                }}
                onAddClass={() => {
                  setSidebarOpen(false);
                  setManage({ tab: "classes" });
                }}
                onManage={() => {
                  setSidebarOpen(false);
                  setManage({ tab: "classes" });
                }}
                onOpenDashboard={() => {
                  setSidebarOpen(false);
                  setDashboardOpen(true);
                }}
                onNavigate={() => setSidebarOpen(false)}
              />
            </div>
          </div>
        ) : null}

        <main className="print-main relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {selectedSet ? (
            <>
              <Viewer
                set={selectedSet}
                files={files}
                filesLoading={filesLoading}
                busy={busy}
                onClose={() => void closeViewer()}
                onToggleStatus={() => void toggleStatus()}
                onEdit={() => setDialog({ mode: "edit" })}
                onDelete={() => setConfirm({ type: "trash", set: selectedSet })}
                onPrint={() => void handlePrint()}
                onPrintAll={() => setPrintIds([selectedSet.id])}
                onReorder={(fileId, direction) => void reorderFile(fileId, direction)}
                sidePanel={sidePanel}
                onSidePanelChange={setSidePanel}
                memoPanel={
                  <MemoPanel
                    ref={memoRef}
                    setId={selectedSet.id}
                    initialMemo={selectedSet.memo}
                    variant="panel"
                    onClose={() => setSidePanel(null)}
                  />
                }
                queuePosition={queuePosition}
                onPrevSet={
                  queueIndex > 0 ? () => void openSetById(viewerQueue[queueIndex - 1]) : undefined
                }
                onNextSet={
                  queueIndex >= 0 && queueIndex < viewerQueue.length - 1
                    ? () => void openSetById(viewerQueue[queueIndex + 1])
                    : undefined
                }
              />
            </>
          ) : (
            <ListPanel
              mode={mode}
              title={view.title}
              subtitle={view.subtitle}
              sets={list}
              loading={listLoading}
              error={listError}
              query={query}
              sort={sort}
              statusFilter={statusFilter}
              hasCategories={catalogs.categories.length > 0}
              onSortChange={setSort}
              onStatusFilterChange={setStatusFilter}
              onSelect={(set) => void openSetById(set.id)}
              onOpenMany={(ids) => void handleOpenMany(ids)}
              onDownload={handleDownload}
              onPrint={handlePrintIds}
              onStatusMany={(ids, status) => void handleStatusMany(ids, status)}
              onTrashMany={handleTrashMany}
              onRestoreMany={(ids) => void handleRestoreMany(ids)}
              onPurgeMany={handlePurgeMany}
              onReorder={(ids) => void handleReorder(ids)}
              onRestore={(set) => void handleRestore(set)}
              onDeleteForever={(set) => setConfirm({ type: "purge", set })}
              onAdd={() => setDialog({ mode: "create" })}
              onRetry={bump}
              onSeedCategories={() => void handleSeedCategories()}
              seeding={seeding}
            />
          )}
        </main>
      </div>

      <DashboardDialog
        open={dashboardOpen}
        version={version}
        onClose={() => setDashboardOpen(false)}
        onOpenClass={(id) => {
          setDashboardOpen(false);
          void selectMode({ kind: "class", id });
        }}
        onOpenStudent={(id) => {
          setDashboardOpen(false);
          void selectMode({ kind: "student", id });
        }}
        onOpenSet={(id) => {
          setDashboardOpen(false);
          void openSetById(id);
        }}
      />

      <AnswerSetDialog
        open={dialog !== null}
        mode={dialog?.mode ?? "create"}
        editing={dialog?.mode === "edit" ? selectedSet : null}
        files={files}
        catalogs={catalogs}
        defaultCategoryId={defaults.categoryId}
        defaultClassId={defaults.classId}
        defaultStudentId={defaults.studentId}
        onClose={() => setDialog(null)}
        onSaved={(setId) => void handleSaved(setId)}
        onManageCategories={() => {
          setDialog(null);
          setManage({ tab: "categories" });
        }}
      />

      <ManageDialog
        open={manage !== null}
        catalogs={catalogs}
        treeSets={treeSets}
        initialTab={manage?.tab ?? "classes"}
        onClose={() => setManage(null)}
        onChanged={bump}
      />

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirmIsMany
            ? confirmIsPurge
              ? "선택한 답지 영구 삭제"
              : "선택한 답지 휴지통으로 이동"
            : confirmIsPurge
              ? "영구 삭제"
              : "휴지통으로 이동"
        }
        description={
          confirmIsMany
            ? confirmIsPurge
              ? "선택한 답지와 첨부 파일을 저장소에서 완전히 삭제합니다. 되돌릴 수 없습니다."
              : "선택한 답지를 휴지통으로 옮깁니다. 원본 파일과 메모는 유지되며 30일 동안 복구할 수 있습니다."
            : confirmIsPurge
              ? "이 답지와 첨부 파일을 저장소에서 완전히 삭제합니다. 되돌릴 수 없습니다."
              : "답지를 휴지통으로 옮깁니다. 원본 파일과 메모는 유지되며 언제든 복구할 수 있습니다."
        }
        confirmLabel={
          confirmIsMany
            ? confirmIsPurge
              ? "영구 삭제"
              : "휴지통으로 이동"
            : confirmIsPurge
              ? "영구 삭제"
              : "휴지통으로 이동"
        }
        tone={confirmIsPurge ? "danger" : "primary"}
        busy={busy || batchBusy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          if (confirm.type === "trashMany" || confirm.type === "purgeMany") {
            void handleConfirmBatch();
            return;
          }
          if (confirm.type === "purge") void handlePurge(confirm.set);
          else void handleTrash(confirm.set);
        }}
      >
        {confirm ? (
          <div className="rounded-lg border border-line bg-slate-50 px-3 py-2.5">
            {confirm.type === "trash" || confirm.type === "purge" ? (
              <>
                <p className="text-[13px] font-semibold text-ink">{confirm.set.title}</p>
                <p className="mt-0.5 text-[12px] text-muted">
                  첨부 파일 {confirm.set.file_count}개
                  {confirm.set.student_name ? ` · ${confirm.set.student_name}` : ""}
                  {confirm.set.category_name ? ` · ${confirm.set.category_name}` : ""}
                </p>
              </>
            ) : (
              <>
                <p className="text-[13px] font-semibold text-ink">
                  답지 {confirm.ids.length}개를 선택했습니다
                </p>
                <p className="mt-0.5 line-clamp-2 text-[12px] text-muted">
                  {confirm.titles.slice(0, 6).join(" · ")}
                  {confirm.titles.length > 6 ? ` 외 ${confirm.titles.length - 6}개` : ""}
                </p>
              </>
            )}
            {confirmIsPurge ? (
              <p className="mt-1.5 text-[11.5px] font-medium text-red-600">
                영구 삭제 후에는 복구할 수 없습니다.
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>

      <PrintDialog open={printIds !== null} ids={printIds ?? []} onClose={() => setPrintIds(null)} />

      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        size="md"
        title="키보드 단축키"
        description="입력창에 커서가 있을 때는 단축키가 동작하지 않습니다."
        footer={
          <Button variant="secondary" onClick={() => setHelpOpen(false)}>
            닫기
          </Button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-subtle">목록</p>
            <ShortcutTable
              rows={[
                ["↑ ↓ / j k", "위아래로 이동"],
                ["Enter", "선택한 답지 열기"],
                ["x", "선택 표시/해제"],
                ["Ctrl + A", "전체 선택"],
                ["Esc", "선택 해제"],
                ["c", "완료 상태 바꾸기"],
                ["p", "선택한 답지 인쇄"],
                ["Delete", "휴지통 이동 / 영구 삭제"],
                ["?", "이 도움말"],
              ]}
            />
          </div>
          <div>
            <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-subtle">뷰어</p>
            <ShortcutTable
              rows={[
                ["← →", "이전/다음 파일"],
                ["Shift + ← →", "이전/다음 답지"],
                ["PageUp / PageDown", "PDF 페이지 이동"],
                ["Ctrl + 휠", "확대/축소"],
                ["Esc", "목록으로 돌아가기"],
              ]}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

function ShortcutTable({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="divide-y divide-line rounded-xl border border-line bg-white">
      {rows.map(([keys, description]) => (
        <div key={keys} className="flex items-center justify-between gap-3 px-3 py-2">
          <dt className="shrink-0 rounded border border-line bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
            {keys}
          </dt>
          <dd className="text-right text-[12px] text-muted">{description}</dd>
        </div>
      ))}
    </dl>
  );
}
