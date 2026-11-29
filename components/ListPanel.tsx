"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Badge, Button, EmptyState, IconButton, Select, Skeleton } from "@/components/ui";
import { cn, formatDate } from "@/lib/utils";
import type {
  AnswerSetSummary,
  AnswerStatus,
  LibraryMode,
  SortKey,
  StatusFilter,
} from "@/lib/types";

const SORT_LABELS: Record<SortKey, string> = {
  recent: "최근 등록순",
  oldest: "오래된 등록순",
  date: "학습일 최신순",
  date_asc: "학습일 오래된순",
  title: "이름순",
  number: "번호순",
  manual: "직접 정렬",
};

const TRASH_DAYS = 30;

function trashDaysLeft(deletedAt: string | null): number | null {
  if (!deletedAt) return null;
  const deadline = new Date(deletedAt).getTime() + TRASH_DAYS * 24 * 60 * 60 * 1000;
  const left = deadline - Date.now();
  return Math.max(0, Math.ceil(left / (24 * 60 * 60 * 1000)));
}

interface ListPanelProps {
  mode: LibraryMode;
  title: string;
  subtitle?: string;
  sets: AnswerSetSummary[];
  loading: boolean;
  error: string | null;
  query: string;
  sort: SortKey;
  statusFilter: StatusFilter;
  hasCategories: boolean;
  onSortChange: (sort: SortKey) => void;
  onStatusFilterChange: (filter: StatusFilter) => void;
  onSelect: (set: AnswerSetSummary) => void;
  onOpenMany: (ids: string[]) => void;
  onDownload: (setIds: string[]) => void;
  onPrint: (ids: string[]) => void;
  onStatusMany: (ids: string[], status: AnswerStatus) => void;
  onTrashMany: (ids: string[]) => void;
  onRestoreMany: (ids: string[]) => void;
  onPurgeMany: (ids: string[]) => void;
  onReorder: (ids: string[]) => void;
  onRestore: (set: AnswerSetSummary) => void;
  onDeleteForever: (set: AnswerSetSummary) => void;
  onAdd: () => void;
  onRetry: () => void;
  onSeedCategories: () => void;
  seeding: boolean;
}

export function ListPanel({
  mode,
  title,
  subtitle,
  sets,
  loading,
  error,
  query,
  sort,
  statusFilter,
  hasCategories,
  onSortChange,
  onStatusFilterChange,
  onSelect,
  onOpenMany,
  onDownload,
  onPrint,
  onStatusMany,
  onTrashMany,
  onRestoreMany,
  onPurgeMany,
  onReorder,
  onRestore,
  onDeleteForever,
  onAdd,
  onRetry,
  onSeedCategories,
  seeding,
}: ListPanelProps) {
  const isTrash = mode.kind === "trash";
  const manual = sort === "manual" && !isTrash;

  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const downloadable = useMemo(() => sets.filter((set) => set.file_count > 0), [sets]);
  const selectedSets = useMemo(
    () => sets.filter((set) => selected.has(set.id)),
    [sets, selected],
  );
  const chosenFiles = useMemo(
    () => selectedSets.filter((set) => set.file_count > 0),
    [selectedSets],
  );
  const allSelected = sets.length > 0 && sets.every((set) => selected.has(set.id));
  const someSelected = selected.size > 0 && !allSelected;

  // 목록이 바뀌면 사라진 답지는 선택에서 제외한다.
  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(sets.map((set) => set.id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [sets]);

  useEffect(() => {
    setFocusIndex((index) => Math.min(index, Math.max(0, sets.length - 1)));
  }, [sets.length]);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAll = (checked: boolean) => {
    setSelected(checked ? new Set(sets.map((set) => set.id)) : new Set());
  };

  const focusRow = (index: number) => {
    const next = Math.max(0, Math.min(index, sets.length - 1));
    setFocusIndex(next);
    const set = sets[next];
    if (set) rowRefs.current.get(set.id)?.scrollIntoView({ block: "nearest" });
  };

  // 목록 키보드 단축키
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
      if (sets.length === 0) return;

      const current = sets[Math.min(focusIndex, sets.length - 1)];
      const key = event.key;

      if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "a") {
        event.preventDefault();
        selectAll(true);
        return;
      }

      if (key === "ArrowDown" || key === "j") {
        event.preventDefault();
        focusRow(focusIndex + 1);
        return;
      }
      if (key === "ArrowUp" || key === "k") {
        event.preventDefault();
        focusRow(focusIndex - 1);
        return;
      }
      if (key === "Escape") {
        if (selected.size > 0) setSelected(new Set());
        return;
      }
      if (!current) return;

      if (key === "Enter") {
        event.preventDefault();
        onSelect(current);
        return;
      }
      if (key === "x" || key === "X") {
        event.preventDefault();
        toggle(current.id);
        return;
      }
      if ((key === "c" || key === "C") && !isTrash) {
        event.preventDefault();
        onStatusMany(
          [current.id],
          current.status === "completed" ? "incomplete" : "completed",
        );
        return;
      }
      if ((key === "p" || key === "P") && !isTrash) {
        event.preventDefault();
        onPrint([current.id]);
        return;
      }
      if (key === "Delete" || key === "Backspace") {
        event.preventDefault();
        if (isTrash) onPurgeMany([current.id]);
        else onTrashMany([current.id]);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    focusIndex,
    isTrash,
    onPrint,
    onPurgeMany,
    onSelect,
    onStatusMany,
    onTrashMany,
    selected.size,
    sets,
    toggle,
  ]);

  const moveTo = (sourceId: string, targetId: string) => {
    const from = sets.findIndex((set) => set.id === sourceId);
    const to = sets.findIndex((set) => set.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...sets];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next.map((set) => set.id));
  };

  const moveBy = (id: string, direction: -1 | 1) => {
    const from = sets.findIndex((set) => set.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= sets.length) return;
    const next = [...sets];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next.map((set) => set.id));
  };

  const handleDownload = () => {
    const ids = (chosenFiles.length > 0 ? chosenFiles : downloadable).map((set) => set.id);
    if (ids.length > 0) onDownload(ids);
  };

  const selectedIds = selectedSets.map((set) => set.id);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <header className="border-b border-line bg-white/85 px-4 py-3 backdrop-blur sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-subtle">
              <Icon name={isTrash ? "trash" : "folder"} className="h-3.5 w-3.5" />
              <span>{isTrash ? "휴지통" : "답지 목록"}</span>
              {subtitle ? (
                <>
                  <Icon name="chevron-right" className="h-3 w-3" />
                  <span className="truncate text-muted">{subtitle}</span>
                </>
              ) : null}
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <h1 className="truncate text-[17px] font-bold tracking-tight text-ink">{title}</h1>
              <span className="shrink-0 text-[12px] font-medium text-subtle">
                {loading ? "불러오는 중…" : `${sets.length}개`}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isTrash ? (
              <div className="flex shrink-0 rounded-lg border border-line bg-white p-0.5 shadow-xs">
                {(
                  [
                    { value: "all", label: "전체" },
                    { value: "incomplete", label: "미완료" },
                    { value: "completed", label: "완료" },
                  ] as Array<{ value: StatusFilter; label: string }>
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onStatusFilterChange(option.value)}
                    className={cn(
                      "h-7 whitespace-nowrap rounded-[6px] px-2.5 text-[12px] font-medium transition-colors",
                      statusFilter === option.value
                        ? "bg-brand-50 text-brand-700"
                        : "text-muted hover:text-ink",
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : null}

            {!isTrash && downloadable.length > 0 ? (
              <Button
                size="sm"
                variant="secondary"
                icon="download"
                onClick={handleDownload}
                className="shrink-0"
                title={
                  chosenFiles.length > 0
                    ? `선택한 답지 ${chosenFiles.length}개를 ZIP으로 받기`
                    : `현재 목록의 답지 ${downloadable.length}개를 ZIP으로 받기`
                }
              >
                {chosenFiles.length > 0 ? `선택 ${chosenFiles.length}개 ZIP` : "전체 ZIP"}
              </Button>
            ) : null}

            <Select
              aria-label="정렬"
              value={sort}
              onChange={(event) => onSortChange(event.target.value as SortKey)}
              className="h-8 w-[128px] shrink-0 text-[12.5px]"
            >
              {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABELS[key]}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        <div className="mx-auto max-w-4xl">
          {selected.size > 0 ? (
            <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50/95 px-2.5 py-2 shadow-sm backdrop-blur">
              <span className="mr-1 text-[12px] font-semibold text-brand-800">
                선택 {selected.size}개
              </span>

              {!isTrash ? (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="check"
                    onClick={() => onStatusMany(selectedIds, "completed")}
                  >
                    완료
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="restore"
                    onClick={() => onStatusMany(selectedIds, "incomplete")}
                  >
                    미완료
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="eye"
                    onClick={() => onOpenMany(selectedIds)}
                  >
                    열기
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="printer"
                    onClick={() => onPrint(selectedIds)}
                  >
                    인쇄
                  </Button>
                  {chosenFiles.length > 0 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="download"
                      onClick={() => onDownload(chosenFiles.map((set) => set.id))}
                    >
                      ZIP
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="trash"
                    className="text-red-600 hover:bg-red-50"
                    onClick={() => onTrashMany(selectedIds)}
                  >
                    삭제
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="restore"
                    onClick={() => onRestoreMany(selectedIds)}
                  >
                    복구
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="trash"
                    className="text-red-600 hover:bg-red-50"
                    onClick={() => onPurgeMany(selectedIds)}
                  >
                    영구 삭제
                  </Button>
                </>
              )}

              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="ml-auto shrink-0 px-1 text-[11.5px] font-medium text-subtle transition-colors hover:text-ink"
              >
                선택 해제
              </button>
            </div>
          ) : null}

          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3.5">
                  <Skeleton className="h-9 w-9 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-1/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                  <Skeleton className="h-3 w-14" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="rounded-xl border border-line bg-white">
              <EmptyState
                icon="alert"
                title="목록을 불러오지 못했습니다"
                description={error}
                action={
                  <div className="flex gap-2">
                    <Button size="sm" icon="restore" onClick={onRetry}>
                      다시 시도
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => window.location.reload()}>
                      새로고침
                    </Button>
                  </div>
                }
              />
            </div>
          ) : sets.length === 0 ? (
            <div className="rounded-xl border border-line bg-white">
              <EmptyState
                icon={isTrash ? "trash" : query ? "search" : "layers"}
                title={
                  isTrash
                    ? "휴지통이 비어 있습니다"
                    : query
                      ? `"${query}" 검색 결과가 없습니다`
                      : "아직 등록된 답지가 없습니다"
                }
                description={
                  isTrash
                    ? "삭제한 답지는 여기로 이동합니다. 복구하거나 영구 삭제할 수 있으며, 30일이 지나면 자동으로 정리됩니다."
                    : query
                      ? "제목, 학습지 이름, 번호, 학생, 반, 메모, 날짜를 함께 검색했습니다. 다른 검색어를 입력해 보세요."
                      : "사진 여러 장이나 PDF를 하나의 답지 폴더로 묶어 등록해 보세요. 반·학생·카테고리로 빠르게 찾을 수 있습니다."
                }
                action={
                  isTrash ? null : query ? (
                    <Button size="sm" variant="secondary" onClick={() => onStatusFilterChange("all")}>
                      필터 초기화
                    </Button>
                  ) : (
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button size="sm" variant="primary" icon="plus" onClick={onAdd}>
                        답지 추가
                      </Button>
                      {!hasCategories ? (
                        <Button size="sm" variant="secondary" icon="sparkles" loading={seeding} onClick={onSeedCategories}>
                          기본 카테고리 만들기
                        </Button>
                      ) : null}
                    </div>
                  )
                }
              />
            </div>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
                <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-muted">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(element) => {
                      if (element) element.indeterminate = someSelected;
                    }}
                    onChange={(event) => selectAll(event.target.checked)}
                    className="h-4 w-4 cursor-pointer rounded border-line accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                  />
                  전체 선택
                </label>
                <span className="text-[11.5px] text-subtle">
                  {manual
                    ? "⋮⋮ 손잡이를 끌어서 순서를 바꿀 수 있습니다."
                    : "정렬을 ‘직접 정렬’로 바꾸면 끌어서 순서를 바꿀 수 있습니다."}
                </span>
              </div>

              <ul className="space-y-2">
                {sets.map((set, index) => {
                  const daysLeft = isTrash ? trashDaysLeft(set.deleted_at) : null;
                  const focused = sets[focusIndex]?.id === set.id;

                  return (
                    <li
                      key={set.id}
                      onDragOver={(event) => {
                        if (!manual || !draggingId) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        setDropId(set.id);
                      }}
                      onDragLeave={() => {
                        if (dropId === set.id) setDropId(null);
                      }}
                      onDrop={(event) => {
                        if (!manual) return;
                        event.preventDefault();
                        const source = draggingId || event.dataTransfer.getData("text/plain");
                        if (source && source !== set.id) moveTo(source, set.id);
                        setDraggingId(null);
                        setDropId(null);
                      }}
                    >
                      <div
                        className={cn(
                          "group flex items-stretch gap-1 overflow-hidden rounded-xl border bg-white shadow-xs transition-all hover:border-brand-200 hover:shadow-sm",
                          dropId === set.id ? "border-brand-500 ring-2 ring-brand-500/25" : "border-line",
                          focused && dropId !== set.id ? "border-brand-300" : "",
                          draggingId === set.id ? "opacity-40" : "",
                        )}
                      >
                        {manual ? (
                          <span
                            draggable
                            onDragStart={(event) => {
                              setDraggingId(set.id);
                              event.dataTransfer.effectAllowed = "move";
                              try {
                                event.dataTransfer.setData("text/plain", set.id);
                              } catch {
                                /* 일부 브라우저는 텍스트 설정을 막는다. */
                              }
                            }}
                            onDragEnd={() => {
                              setDraggingId(null);
                              setDropId(null);
                            }}
                            aria-hidden
                            title="끌어서 순서 바꾸기"
                            className="flex shrink-0 cursor-grab items-center pl-2 text-slate-300 transition-colors hover:text-slate-500 active:cursor-grabbing"
                          >
                            <Icon name="grip" className="h-4 w-4" />
                          </span>
                        ) : null}

                        <label
                          className="flex shrink-0 cursor-pointer items-center pl-2.5 pr-0.5"
                          title="답지 선택"
                        >
                          <input
                            type="checkbox"
                            checked={selected.has(set.id)}
                            onChange={() => toggle(set.id)}
                            aria-label={`${set.title} 선택`}
                            className="h-4 w-4 cursor-pointer rounded border-line accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
                          />
                        </label>

                        <button
                          type="button"
                          ref={(element) => {
                            if (element) rowRefs.current.set(set.id, element);
                            else rowRefs.current.delete(set.id);
                          }}
                          onClick={() => {
                            setFocusIndex(index);
                            onSelect(set);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500/40"
                        >
                          <div
                            className={cn(
                              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                              set.status === "completed"
                                ? "bg-emerald-50 text-emerald-600"
                                : "bg-slate-100 text-slate-500",
                            )}
                          >
                            <Icon name={set.status === "completed" ? "check-circle" : "file-text"} className="h-4.5 w-4.5" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-[14px] font-semibold text-ink">{set.title}</span>
                              {set.status === "completed" ? (
                                <Badge tone="success">
                                  <Icon name="check" className="h-3 w-3" /> 완료
                                </Badge>
                              ) : null}
                              {set.category_name ? <Badge tone="brand">{set.category_name}</Badge> : null}
                              {isTrash && daysLeft !== null ? (
                                <Badge tone={daysLeft <= 7 ? "danger" : "warning"}>
                                  {daysLeft <= 0 ? "자동 삭제 대기" : `${daysLeft}일 후 자동 삭제`}
                                </Badge>
                              ) : null}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted">
                              {set.class_name ? <span>{set.class_name}</span> : null}
                              {set.class_name && set.student_name ? <span className="text-line-strong">·</span> : null}
                              {set.student_name ? <span className="font-medium text-slate-600">{set.student_name}</span> : null}
                              {(set.class_name || set.student_name) && (set.worksheet_name || set.worksheet_number) ? (
                                <span className="text-line-strong">·</span>
                              ) : null}
                              {set.worksheet_name ? <span>{set.worksheet_name}</span> : null}
                              {set.worksheet_number ? <span className="text-subtle">No.{set.worksheet_number}</span> : null}
                              {set.chapter ? <span className="truncate text-subtle">{set.chapter}</span> : null}
                              {!set.class_name && !set.student_name && !set.worksheet_name && !set.worksheet_number ? (
                                <span className="text-subtle">공용 답지</span>
                              ) : null}
                            </div>
                          </div>

                          <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
                            <span className="text-[12px] font-medium text-slate-500">
                              {formatDate(set.answer_date ?? set.created_at.slice(0, 10))}
                            </span>
                            <span className="flex items-center gap-1 text-[11.5px] text-subtle">
                              <Icon name="image" className="h-3 w-3" />
                              파일 {set.file_count}개
                            </span>
                          </div>
                          <Icon
                            name="chevron-right"
                            className="hidden h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-400 sm:block"
                          />
                        </button>

                        {manual ? (
                          <div className="flex shrink-0 items-center">
                            <IconButton
                              icon="chevron-up"
                              label="위로 이동"
                              size="sm"
                              disabled={index === 0}
                              onClick={() => moveBy(set.id, -1)}
                            />
                            <IconButton
                              icon="chevron-down"
                              label="아래로 이동"
                              size="sm"
                              disabled={index === sets.length - 1}
                              onClick={() => moveBy(set.id, 1)}
                            />
                          </div>
                        ) : null}

                        {isTrash ? (
                          <div className="flex shrink-0 items-center gap-1 pr-2">
                            <IconButton icon="restore" label="복구" size="sm" onClick={() => onRestore(set)} />
                            <IconButton
                              icon="trash"
                              label="영구 삭제"
                              size="sm"
                              className="text-red-500 hover:bg-red-50 hover:text-red-600"
                              onClick={() => onDeleteForever(set)}
                            />
                          </div>
                        ) : (
                          <div className="flex shrink-0 items-center pr-2 sm:hidden">
                            <Icon name="chevron-right" className="h-4 w-4 text-slate-300" />
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {isTrash && sets.length > 0 ? (
            <p className="mt-4 text-center text-[12px] leading-relaxed text-subtle">
              휴지통의 답지는 30일 동안 보관되며, 기간이 지나면 원본 파일과 함께 자동으로 영구 삭제됩니다.
            </p>
          ) : null}

          {!isTrash && sets.length > 0 ? (
            <p className="mt-4 text-center text-[11px] leading-relaxed text-subtle">
              ↑↓ 이동 · Enter 열기 · x 선택 · c 완료 · Delete 삭제 · p 인쇄 · Ctrl+A 전체 선택 · ? 도움말
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
