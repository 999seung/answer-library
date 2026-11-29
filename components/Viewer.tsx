"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  }, [goPrev, goNext, onClose, onNextSet, onPrevSet]);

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
    <section className="print-viewer flex min-h-0 flex-1 flex-col bg-white">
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
      </div>

      {/* 파일 목록(썸네일) */}
      <div className="print-hide shrink-0 border-t border-line bg-white px-3 py-2 sm:px-5">
        <div className="mb-1.5 flex items-center justify-between">
          <p className="text-[11.5px] font-medium text-subtle">
            {files.length > 0 ? `파일 ${files.length}개` : "파일 없음"}
            {current ? ` · ${index + 1}/${files.length}` : ""}
          </p>
          {files.length > 1 ? (
            <p className="hidden text-[11px] text-subtle sm:block">썸네일에 마우스를 올리면 순서를 바꿀 수 있습니다</p>
          ) : null}
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
          {files.map((file, fileIndex) => (
            <FileTab
              key={file.id}
              file={file}
              active={fileIndex === index}
              order={fileIndex + 1}
              thumbnailUrl={file.thumbnail_path ? urls[file.thumbnail_path] : urls[file.storage_path]}
              onClick={() => setIndex(fileIndex)}
              onMoveLeft={fileIndex > 0 ? () => onReorder(file.id, -1) : undefined}
              onMoveRight={fileIndex < files.length - 1 ? () => onReorder(file.id, 1) : undefined}
            />
          ))}
          {!filesLoading && files.length === 0 ? (
            <p className="py-3 text-[12px] text-subtle">이미지나 PDF를 추가하면 여기에 표시됩니다.</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── 파일 탭 ───────────────────────── */

function FileTab({
  file,
  active,
  order,
  thumbnailUrl,
  onClick,
  onMoveLeft,
  onMoveRight,
}: {
  file: AnswerFileRow;
  active: boolean;
  order: number;
  thumbnailUrl?: string;
  onClick: () => void;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
}) {
  return (
    <div className="group relative shrink-0">
      <button
        type="button"
        onClick={onClick}
        title={`${file.original_filename} · ${formatBytes(file.file_size)}`}
        className={cn(
          "relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border bg-slate-50 transition-all",
          active
            ? "border-brand-500 ring-2 ring-brand-500/25"
            : "border-line hover:border-brand-300",
        )}
      >
        {file.mime_type === "application/pdf" ? (
          <div className="flex flex-col items-center gap-0.5 text-red-500">
            <Icon name="file-text" className="h-5 w-5" />
            <span className="text-[9px] font-bold tracking-wide">PDF</span>
          </div>
        ) : thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbnailUrl} alt={file.original_filename} className="h-full w-full object-cover" />
        ) : (
          <Skeleton className="h-full w-full" />
        )}
        <span className="absolute left-0.5 top-0.5 rounded bg-slate-900/60 px-1 text-[9.5px] font-semibold text-white">
          {order}
        </span>
      </button>

      {active && (onMoveLeft || onMoveRight) ? (
        <div className="absolute -bottom-1 left-1/2 flex -translate-x-1/2 gap-0.5 rounded-full border border-line bg-white px-0.5 shadow-sm">
          <button
            type="button"
            onClick={onMoveLeft}
            disabled={!onMoveLeft}
            aria-label="앞으로 이동"
            className="flex h-4 w-4 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-25"
          >
            <Icon name="chevron-left" className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onMoveRight}
            disabled={!onMoveRight}
            aria-label="뒤로 이동"
            className="flex h-4 w-4 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-25"
          >
            <Icon name="chevron-right" className="h-3 w-3" />
          </button>
        </div>
      ) : null}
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
