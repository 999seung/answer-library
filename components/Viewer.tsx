"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Badge, Button, IconButton, Skeleton, Spinner } from "@/components/ui";
import { getSignedUrl } from "@/lib/storage";
import type { AnswerFileRow, AnswerSetSummary } from "@/lib/types";
import { clamp, cn, formatBytes, formatDate, shortName } from "@/lib/utils";

interface ViewerProps {
  set: AnswerSetSummary;
  files: AnswerFileRow[];
  filesLoading: boolean;
  busy: boolean;
  onClose: () => void;
  onToggleStatus: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onPrint: () => void;
  onPrintAll: () => void;
  onReorder: (fileId: string, direction: -1 | 1) => void;
  /** 오른쪽 보조 패널: 파일 목록 / 메모 */
  sidePanel?: "files" | "memo" | null;
  onSidePanelChange?: (panel: "files" | "memo" | null) => void;
  /** 오른쪽 메모 드로어 내용. 인쇄를 위해 닫혀 있어도 마운트한다. */
  memoPanel?: ReactNode;
  /** 여러 답지를 이어서 열었을 때의 위치. */
  queuePosition?: { index: number; total: number } | null;
  onPrevSet?: () => void;
  onNextSet?: () => void;
}

export function Viewer({
  set,
  files,
  filesLoading,
  busy,
  onClose,
  onToggleStatus,
  onEdit,
  onDelete,
  onPrint,
  onPrintAll,
  onReorder,
  sidePanel = null,
  onSidePanelChange,
  memoPanel,
  queuePosition,
  onPrevSet,
  onNextSet,
}: ViewerProps) {
  const [index, setIndex] = useState(0);
  const [zoomPercent, setZoomPercent] = useState(100);
  const stageRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const urls = useSignedUrls(files);
  const current = files[index] ?? null;

  useEffect(() => {
    setIndex(0);
  }, [set.id]);

  useEffect(() => {
    if (index > files.length - 1) setIndex(Math.max(0, files.length - 1));
  }, [files.length, index]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const goPrev = useCallback(() => setIndex((i) => clamp(i - 1, 0, Math.max(0, files.length - 1))), [files.length]);
  const goNext = useCallback(() => setIndex((i) => clamp(i + 1, 0, Math.max(0, files.length - 1))), [files.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (document.querySelector("[role='dialog']")) return;

      if (event.key === "Escape") {
        event.preventDefault();
        if (sidePanel) {
          onSidePanelChange?.(null);
          return;
        }
        onClose();
        return;
      }
      // Shift + ←/→ 는 파일이 아니라 답지 자체를 넘긴다.
      if (event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        const handler = event.key === "ArrowLeft" ? onPrevSet : onNextSet;
        if (handler) {
          event.preventDefault();
          handler();
        }
        return;
      }
      if (event.key === "ArrowLeft") goPrev();
      if (event.key === "ArrowRight") goNext();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [goPrev, goNext, onClose, onNextSet, onPrevSet, sidePanel, onSidePanelChange]);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (stageRef.current) {
        await stageRef.current.requestFullscreen();
      }
    } catch {
      // 브라우저가 전체화면을 막는 경우 조용히 무시한다.
    }
  }

  const currentUrl = current ? urls[current.storage_path] : undefined;
  const fileKind = current?.mime_type === "application/pdf" ? "pdf" : "image";

  return (
    <section className="print-viewer relative flex min-h-0 flex-1 flex-col bg-white">
      {/* 인쇄 전용 머리글 */}
      <div className="print-header hidden">
        <h1 className="text-[18pt] font-bold leading-tight text-black">{set.title}</h1>
        <p className="mt-1 text-[9.5pt] text-slate-600">
          {[
            set.class_name,
            set.student_name,
            set.category_name,
            set.answer_date ? formatDate(set.answer_date) : null,
            set.worksheet_name,
            set.worksheet_number ? `No.${set.worksheet_number}` : null,
            set.chapter,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-0.5 text-[9pt] text-slate-500">
          {set.status === "completed" ? "완료" : "미완료"}
          {current ? ` · 파일 ${index + 1}/${files.length} (${current.original_filename})` : ""}
        </p>
      </div>

      {/* 헤더 */}
      <header className="print-hide border-b border-line px-3 py-2.5 sm:px-5">
        <div className="flex items-start gap-2">
          <IconButton icon="arrow-left" label="목록으로" onClick={onClose} className="mt-0.5 shrink-0" />

          {queuePosition && queuePosition.total > 1 ? (
            <div className="mt-0.5 flex shrink-0 items-center gap-0.5 rounded-lg border border-line bg-white px-0.5 py-0.5 shadow-xs">
              <IconButton
                icon="chevron-left"
                label="이전 답지 (Shift+←)"
                size="sm"
                disabled={!onPrevSet}
                onClick={onPrevSet}
              />
              <span className="min-w-[42px] text-center text-[11.5px] font-semibold tabular-nums text-slate-600">
                {queuePosition.index + 1}/{queuePosition.total}
              </span>
              <IconButton
                icon="chevron-right"
                label="다음 답지 (Shift+→)"
                size="sm"
                disabled={!onNextSet}
                onClick={onNextSet}
              />
            </div>
          ) : null}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="truncate text-[15px] font-bold tracking-tight text-ink">{set.title}</h1>
              {set.status === "completed" ? (
                <Badge tone="success">
                  <Icon name="check" className="h-3 w-3" /> 완료
                </Badge>
              ) : (
                <Badge tone="warning">미완료</Badge>
              )}
              {set.category_name ? <Badge tone="brand">{set.category_name}</Badge> : null}
            </div>

            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted">
              {set.class_name ? <span>{set.class_name}</span> : null}
              {set.class_name && set.student_name ? <span className="text-line-strong">·</span> : null}
              {set.student_name ? <span className="font-medium text-slate-600">{set.student_name}</span> : null}
              {set.answer_date ? (
                <>
                  <span className="text-line-strong">·</span>
                  <span>{formatDate(set.answer_date)}</span>
                </>
              ) : null}
              {set.worksheet_name ? (
                <>
                  <span className="text-line-strong">·</span>
                  <span>{set.worksheet_name}</span>
                </>
              ) : null}
              {set.worksheet_number ? <span className="text-subtle">No.{set.worksheet_number}</span> : null}
              {set.chapter ? <span className="truncate text-subtle">{set.chapter}</span> : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <div className="hidden sm:block">
              <Button
                size="sm"
                variant={set.status === "completed" ? "secondary" : "primary"}
                icon={set.status === "completed" ? "restore" : "check"}
                onClick={onToggleStatus}
                disabled={busy}
              >
                {set.status === "completed" ? "완료 취소" : "완료 처리"}
              </Button>
            </div>
            <div className="sm:hidden">
              <IconButton icon={set.status === "completed" ? "restore" : "check"} label="완료 상태 변경" size="sm" onClick={onToggleStatus} disabled={busy} />
            </div>
            <div className="hidden sm:block">
              <Button size="sm" variant="ghost" icon="printer" onClick={onPrint} title="지금 화면에 보이는 페이지만 인쇄">
                현재 화면
              </Button>
            </div>
            <div className="hidden sm:block">
              <Button size="sm" variant="secondary" icon="printer" onClick={onPrintAll} title="이 답지의 모든 파일과 페이지 인쇄">
                전체 인쇄
              </Button>
            </div>
            <div className="sm:hidden">
              <IconButton icon="printer" label="현재 화면 인쇄" size="sm" onClick={onPrint} />
            </div>
            <div className="sm:hidden">
              <IconButton icon="printer" label="전체 페이지 인쇄" size="sm" onClick={onPrintAll} />
            </div>
            <IconButton icon="pencil" label="정보 수정" size="sm" onClick={onEdit} />
            <IconButton
              icon="trash"
              label="휴지통으로 이동"
              size="sm"
              onClick={onDelete}
              className="text-slate-500 hover:bg-red-50 hover:text-red-600"
            />
          </div>
        </div>
      </header>

      {/* 뷰어 */}
      <div
        ref={stageRef}
        className="print-stage relative flex min-h-0 flex-1 flex-col bg-[#f6f7f9]"
      >
        <div className="print-hide absolute left-1/2 top-1.5 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-line bg-white/95 px-1 py-0.5 shadow-sm backdrop-blur">
          <IconButton
            icon="zoom-out"
            label="축소"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent("viewer-zoom", { detail: -1 }))}
          />
          <span className="min-w-[46px] text-center text-[11.5px] font-semibold tabular-nums text-slate-600">
            {zoomPercent}%
          </span>
          <IconButton
            icon="zoom-in"
            label="확대"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent("viewer-zoom", { detail: 1 }))}
          />
          <span className="mx-0.5 h-4 w-px bg-line" />
          <IconButton
            icon="filter"
            label="맞춤 보기"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent("viewer-zoom", { detail: 0 }))}
          />
          <IconButton
            icon={isFullscreen ? "minimize" : "maximize"}
            label="전체화면"
            size="sm"
            onClick={toggleFullscreen}
          />
          {current && fileKind === "image" ? (
            <>
              <span className="mx-0.5 h-4 w-px bg-line" />
              <IconButton
                icon="rotate-cw"
                label="90도 회전"
                size="sm"
                onClick={() => window.dispatchEvent(new CustomEvent("viewer-rotate"))}
              />
            </>
          ) : null}
        </div>

        <div className="print-stage-inner flex min-h-0 flex-1 flex-col pt-10">
          {filesLoading ? (
            <div className="flex flex-1 items-center justify-center">
              <div className="flex items-center gap-2 text-[13px] text-muted">
                <Spinner /> 파일을 불러오는 중…
              </div>
            </div>
          ) : !current ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
              <Icon name="file-plus" className="h-8 w-8 text-slate-300" />
              <p className="text-[13.5px] font-medium text-ink">첨부된 파일이 없습니다</p>
              <p className="text-[12.5px] text-muted">정보 수정에서 사진이나 PDF를 추가해 주세요.</p>
              <Button size="sm" variant="secondary" icon="upload" onClick={onEdit} className="mt-1">
                파일 추가
              </Button>
            </div>
          ) : fileKind === "image" ? (
            <ImageStage
              key={current.id}
              url={currentUrl}
              alt={current.original_filename}
              onZoomReport={setZoomPercent}
            />
          ) : (
            <PdfStage
              key={current.id}
              url={currentUrl}
              onZoomReport={setZoomPercent}
            />
          )}
        </div>

        {/* 이전 / 다음 */}
        {files.length > 1 ? (
          <>
            <button
              type="button"
              onClick={goPrev}
              disabled={index === 0}
              aria-label="이전 파일"
              className="print-hide absolute left-1.5 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-white/95 text-slate-600 shadow-sm transition hover:bg-white disabled:opacity-35"
            >
              <Icon name="chevron-left" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={index >= files.length - 1}
              aria-label="다음 파일"
              className="print-hide absolute right-1.5 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-white/95 text-slate-600 shadow-sm transition hover:bg-white disabled:opacity-35"
            >
              <Icon name="chevron-right" className="h-4 w-4" />
            </button>
          </>
        ) : null}

        {/* 오른쪽 보조 패널 아이콘 */}
        <div
          className={cn(
            "print-hide absolute right-2 top-2 z-40 flex-col gap-1 rounded-xl border border-line bg-white/95 p-1 shadow-sm backdrop-blur",
            sidePanel ? "hidden sm:flex" : "flex",
          )}
        >
        <RailButton
          icon="layers"
          label="파일 목록"
          active={sidePanel === "files"}
          badge={files.length > 0 ? String(files.length) : undefined}
          onClick={() => onSidePanelChange?.(sidePanel === "files" ? null : "files")}
        />
        <RailButton
          icon="pencil"
          label="메모"
          active={sidePanel === "memo"}
          onClick={() => onSidePanelChange?.(sidePanel === "memo" ? null : "memo")}
        />
      </div>

      {/* 파일 목록 드로어 */}
      {sidePanel === "files" ? (
        <aside className="print-hide absolute inset-y-0 right-0 z-30 flex w-[374px] max-w-[92vw] flex-col border-l border-line bg-white shadow-2xl sm:pr-[54px]">
          <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2">
            <p className="text-[12.5px] font-semibold text-ink">
              파일 {files.length}개
              {current ? (
                <span className="ml-1 font-normal text-subtle">
                  {index + 1}/{files.length}
                </span>
              ) : null}
            </p>
            <IconButton icon="x" label="파일 목록 닫기" size="sm" onClick={() => onSidePanelChange?.(null)} />
          </div>

          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-2">
            {filesLoading ? (
              <div className="flex h-full items-center justify-center gap-2 text-[12.5px] text-muted">
                <Spinner /> 불러오는 중…
              </div>
            ) : files.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
                <Icon name="file-plus" className="h-7 w-7 text-slate-300" />
                <p className="text-[12.5px] text-muted">첨부된 파일이 없습니다.</p>
                <Button size="sm" variant="secondary" icon="upload" onClick={onEdit}>
                  파일 추가
                </Button>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {files.map((file, fileIndex) => (
                  <li key={file.id}>
                    <FileListItem
                      file={file}
                      active={fileIndex === index}
                      order={fileIndex + 1}
                      thumbnailUrl={file.thumbnail_path ? urls[file.thumbnail_path] : urls[file.storage_path]}
                      onClick={() => setIndex(fileIndex)}
                      onMoveUp={fileIndex > 0 ? () => onReorder(file.id, -1) : undefined}
                      onMoveDown={fileIndex < files.length - 1 ? () => onReorder(file.id, 1) : undefined}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {files.length > 1 ? (
            <p className="shrink-0 border-t border-line px-3 py-2 text-[11px] leading-relaxed text-subtle">
              ↑↓ 버튼으로 파일 순서를 바꿀 수 있습니다.
            </p>
          ) : null}
        </aside>
      ) : null}

        {/* 메모 드로어 - 인쇄를 위해 닫혀 있어도 마운트하고, 닫힘은 화면 밖으로 이동 */}
        <div
          className={cn(
            "memo-drawer absolute inset-y-0 right-0 z-30 flex w-[414px] max-w-[94vw] flex-col border-l border-line bg-white shadow-2xl transition-transform duration-200 sm:pr-[54px]",
            sidePanel === "memo" ? "translate-x-0" : "pointer-events-none translate-x-full shadow-none",
          )}
          aria-hidden={sidePanel !== "memo"}
          inert={sidePanel !== "memo"}
        >
          {memoPanel}
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── 오른쪽 아이콘 ───────────────────────── */

function RailButton({
  icon,
  label,
  active,
  badge,
  onClick,
}: {
  icon: "layers" | "pencil";
  label: string;
  active: boolean;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "relative flex h-9 w-9 items-center justify-center rounded-lg border transition",
        active
          ? "border-brand-300 bg-brand-50 text-brand-700"
          : "border-transparent text-slate-600 hover:bg-slate-100",
      )}
    >
      <Icon name={icon} className="h-4 w-4" />
      {badge ? (
        <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-brand-600 px-1 text-center text-[9px] font-bold leading-4 text-white">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

/* ───────────────────────── 파일 목록 항목 ───────────────────────── */

function FileListItem({
  file,
  active,
  order,
  thumbnailUrl,
  onClick,
  onMoveUp,
  onMoveDown,
}: {
  file: AnswerFileRow;
  active: boolean;
  order: number;
  thumbnailUrl?: string;
  onClick: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg border p-1.5 transition",
        active ? "border-brand-500 bg-brand-50/60" : "border-line hover:border-brand-300",
      )}
    >
      <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-slate-50">
          {file.mime_type === "application/pdf" ? (
            <span className="flex flex-col items-center text-red-500">
              <Icon name="file-text" className="h-4 w-4" />
              <span className="text-[8px] font-bold tracking-wide">PDF</span>
            </span>
          ) : thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbnailUrl} alt={file.original_filename} className="h-full w-full object-cover" />
          ) : (
            <Skeleton className="h-full w-full" />
          )}
          <span className="absolute left-0 top-0 rounded-br bg-slate-900/60 px-1 text-[9px] font-semibold text-white">
            {order}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-medium text-ink">{file.original_filename}</span>
          <span className="mt-0.5 block text-[11px] text-subtle">{formatBytes(file.file_size)}</span>
        </span>
      </button>

      <span className="flex shrink-0 flex-col">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={!onMoveUp}
          aria-label="위로 이동"
          className="flex h-4 w-4 items-center justify-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-25"
        >
          <Icon name="chevron-up" className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={!onMoveDown}
          aria-label="아래로 이동"
          className="flex h-4 w-4 items-center justify-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-25"
        >
          <Icon name="chevron-down" className="h-3 w-3" />
        </button>
      </span>
    </div>
  );
}

/* ───────────────────────── 이미지 ───────────────────────── */

function ImageStage({
  url,
  alt,
  onZoomReport,
}: {
  url?: string;
  alt: string;
  onZoomReport: (percent: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [fit, setFit] = useState(true);
  const [scale, setScale] = useState(1);
  const [rotate, setRotate] = useState(0);
  const [error, setError] = useState(false);

  const rotated = rotate % 180 !== 0;

  useEffect(() => {
    const onRotate = () => setRotate((value) => (value + 90) % 360);
    window.addEventListener("viewer-rotate", onRotate);
    return () => window.removeEventListener("viewer-rotate", onRotate);
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setBox({ w: rect.width - 24, h: rect.height - 24 });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fitScale = useMemo(() => {
    if (!natural || box.w <= 0 || box.h <= 0) return 1;
    const w = rotated ? natural.h : natural.w;
    const h = rotated ? natural.w : natural.h;
    return Math.min(box.w / w, box.h / h, 1);
  }, [natural, box, rotated]);

  const effective = fit ? fitScale : scale;
  const percent = Math.round(effective * 100);

  useEffect(() => {
    onZoomReport(percent);
  }, [percent, onZoomReport]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<number>).detail;
      if (detail === 0) {
        setFit(true);
        return;
      }
      setFit(false);
      setScale((prev) => {
        const base = fit ? fitScale : prev;
        return clamp(base * (detail > 0 ? 1.25 : 0.8), 0.05, 6);
      });
    };
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setFit(false);
      setScale((prev) => {
        const base = fit ? fitScale : prev;
        return clamp(base * (event.deltaY < 0 ? 1.1 : 0.9), 0.05, 6);
      });
    };
    window.addEventListener("viewer-zoom", handler);
    const element = containerRef.current;
    element?.addEventListener("wheel", wheel, { passive: false });
    return () => {
      window.removeEventListener("viewer-zoom", handler);
      element?.removeEventListener("wheel", wheel);
    };
  }, [fit, fitScale]);

  // 드래그로 이동
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const element = containerRef.current;
    if (!element) return;
    if (element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight) return;
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    };
    element.setPointerCapture(event.pointerId);
    element.dataset.dragging = "true";
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const element = containerRef.current;
    if (!element || !drag.current) return;
    element.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
    element.scrollTop = drag.current.top - (event.clientY - drag.current.y);
  }

  function endDrag() {
    const element = containerRef.current;
    if (element) {
      element.dataset.dragging = "false";
      if (drag.current) {
        try {
          element.releasePointerCapture;
        } catch {
          /* noop */
        }
      }
    }
    drag.current = null;
  }

  const displayW = natural ? natural.w * effective : 0;
  const displayH = natural ? natural.h * effective : 0;

  return (
    <div
      ref={containerRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className="print-image-scroll thin-scroll flex min-h-0 flex-1 cursor-grab overflow-auto p-3 active:cursor-grabbing"
    >
      {error || !url ? (
        <div className="m-auto flex flex-col items-center gap-2 text-center">
          {error ? (
            <>
              <Icon name="alert" className="h-7 w-7 text-slate-300" />
              <p className="text-[13px] text-muted">이미지를 불러오지 못했습니다.</p>
            </>
          ) : (
            <Spinner className="h-5 w-5 text-slate-400" />
          )}
        </div>
      ) : (
        <div
          className="print-image-wrap relative m-auto shrink-0"
          style={{
            width: rotated ? displayH : displayW,
            height: rotated ? displayW : displayH,
            minWidth: natural ? undefined : 200,
            minHeight: natural ? undefined : 240,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={alt}
            draggable={false}
            onLoad={(event) => {
              const image = event.currentTarget;
              setNatural({ w: image.naturalWidth, h: image.naturalHeight });
            }}
            onError={() => setError(true)}
            className="print-image absolute left-1/2 top-1/2 rounded-sm bg-white shadow-lg ring-1 ring-slate-900/5"
            style={{
              width: displayW || undefined,
              height: displayH || undefined,
              transform: `translate(-50%, -50%) rotate(${rotate}deg)`,
              maxWidth: "none",
            }}
          />
        </div>
      )}

    </div>
  );
}

/* ───────────────────────── PDF ───────────────────────── */

function PdfStage({ url, onZoomReport }: { url?: string; onZoomReport: (percent: number) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const docRef = useRef<{ numPages: number; getPage: (n: number) => Promise<unknown> } | null>(null);
  const taskRef = useRef<{ destroy: () => Promise<void> } | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);

  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fit, setFit] = useState(true);
  const [scale, setScale] = useState(1);
  const [baseWidth, setBaseWidth] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [rendering, setRendering] = useState(false);

  // 컨테이너 크기
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setBox({ w: rect.width, h: rect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // 문서 로드
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNumPages(0);
    setPage(1);

    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const task = pdfjs.getDocument({ url });
        taskRef.current = task;
        const doc = await task.promise;
        if (cancelled) {
          void task.destroy().catch(() => undefined);
          return;
        }
        docRef.current = doc as unknown as typeof docRef.current;
        setNumPages(doc.numPages);
        setLoading(false);
      } catch (caught) {
        if (cancelled) return;
        setError(caught instanceof Error ? caught.message : "PDF를 열지 못했습니다.");
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
      docRef.current = null;
      const task = taskRef.current;
      taskRef.current = null;
      if (task) {
        void task.destroy().catch(() => undefined);
      }
    };
  }, [url]);

  const fitScale = useMemo(() => {
    if (!baseWidth || box.w <= 0) return 1;
    return Math.max(0.1, (box.w - 32) / baseWidth);
  }, [baseWidth, box.w]);

  const zoom = fit ? fitScale : scale;

  useEffect(() => {
    onZoomReport(Math.round(zoom * 100));
  }, [zoom, onZoomReport]);

  // 렌더링
  useEffect(() => {
    if (!docRef.current || numPages === 0) return;
    let cancelled = false;

    (async () => {
      setRendering(true);
      try {
        const doc = docRef.current;
        if (!doc) return;
        const pdfPage = (await doc.getPage(page)) as {
          getViewport: (params: { scale: number }) => { width: number; height: number };
          render: (params: Record<string, unknown>) => { promise: Promise<void>; cancel: () => void };
          cleanup: () => void;
        };
        if (cancelled) return;

        const base = pdfPage.getViewport({ scale: 1 });
        if (!baseWidth) setBaseWidth(base.width);

        // 큰 PDF에서도 캔버스가 너무 커지지 않게 픽셀 상한을 둔다.
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const maxWidth = 4096;
        const maxPixels = 12_000_000;
        let renderScale = Math.max(0.1, zoom * dpr);
        if (base.width * renderScale > maxWidth) {
          renderScale = maxWidth / base.width;
        }
        const pixels = base.width * renderScale * base.height * renderScale;
        if (pixels > maxPixels) {
          renderScale *= Math.sqrt(maxPixels / pixels);
        }

        const viewport = pdfPage.getViewport({ scale: renderScale });
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        renderTaskRef.current?.cancel();
        const task = pdfPage.render({ canvasContext: context, viewport, canvas });
        renderTaskRef.current = task as unknown as { cancel: () => void };
        await task.promise;
        pdfPage.cleanup();
      } catch (caught) {
        const name = (caught as { name?: string } | null)?.name;
        if (name !== "RenderingCancelledException" && !cancelled) {
          setError(caught instanceof Error ? caught.message : "PDF 페이지를 그리지 못했습니다.");
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
    };
  }, [page, zoom, numPages, baseWidth]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<number>).detail;
      if (detail === 0) {
        setFit(true);
        return;
      }
      setFit(false);
      setScale((prev) => {
        const base = fit ? fitScale : prev;
        return clamp(base * (detail > 0 ? 1.2 : 0.83), 0.1, 5);
      });
    };
    window.addEventListener("viewer-zoom", handler);
    return () => window.removeEventListener("viewer-zoom", handler);
  }, [fit, fitScale]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (document.querySelector("[role='dialog']")) return;
      if (event.key === "PageDown") {
        event.preventDefault();
        setPage((p) => clamp(p + 1, 1, numPages || 1));
      }
      if (event.key === "PageUp") {
        event.preventDefault();
        setPage((p) => clamp(p - 1, 1, numPages || 1));
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [numPages]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {numPages > 1 ? (
        <div className="print-hide flex items-center justify-center gap-1.5 border-b border-line/70 bg-white/70 px-3 py-1.5">
          <IconButton
            icon="chevron-left"
            label="이전 페이지"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => clamp(p - 1, 1, numPages))}
          />
          <div className="flex items-center gap-1 text-[12px] text-muted">
            <input
              type="number"
              min={1}
              max={numPages}
              value={page}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (Number.isFinite(next) && next >= 1 && next <= numPages) setPage(Math.floor(next));
              }}
              className="h-7 w-12 rounded-md border border-line bg-white px-1.5 text-center text-[12px] font-semibold text-ink tabular-nums focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              aria-label="페이지 번호"
            />
            <span className="tabular-nums">/ {numPages}</span>
          </div>
          <IconButton
            icon="chevron-right"
            label="다음 페이지"
            size="sm"
            disabled={page >= numPages}
            onClick={() => setPage((p) => clamp(p + 1, 1, numPages))}
          />
        </div>
      ) : null}

      <div ref={containerRef} className="print-pdf-scroll thin-scroll relative min-h-0 flex-1 overflow-auto p-4">
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <div className="flex items-center gap-2 text-[13px] text-muted">
              <Spinner /> PDF를 여는 중…
            </div>
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Icon name="alert" className="h-7 w-7 text-slate-300" />
            <p className="text-[13px] font-medium text-ink">PDF를 표시하지 못했습니다</p>
            <p className="max-w-md text-[12px] leading-relaxed text-muted">{error}</p>
            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-[12.5px] font-medium text-ink shadow-xs hover:bg-slate-50"
              >
                <Icon name="maximize" className="h-3.5 w-3.5" /> 새 탭에서 열기
              </a>
            ) : null}
          </div>
        ) : (
          <div className="print-pdf-wrap flex min-h-full justify-center">
            <canvas
              ref={canvasRef}
              className={cn(
                "print-pdf-canvas h-auto max-w-none rounded-sm bg-white shadow-lg ring-1 ring-slate-900/5",
                rendering && "opacity-60",
              )}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── 서명 URL ───────────────────────── */

function useSignedUrls(files: AnswerFileRow[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = files.map((file) => file.id).join("|");

  useEffect(() => {
    let cancelled = false;
    const paths = files
      .flatMap((file) => [file.storage_path, file.thumbnail_path])
      .filter((path): path is string => Boolean(path));

    if (paths.length === 0) {
      setUrls({});
      return;
    }

    (async () => {
      const entries = await Promise.all(
        paths.map(async (path) => {
          try {
            const url = await getSignedUrl(path);
            return [path, url] as const;
          } catch {
            return null;
          }
        }),
      );
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const entry of entries) {
        if (entry) next[entry[0]] = entry[1];
      }
      setUrls(next);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return urls;
}

export { shortName };
