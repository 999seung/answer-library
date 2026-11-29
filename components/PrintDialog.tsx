"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons";
import { Button, Modal, Spinner } from "@/components/ui";
import { getAnswerSetDetail, listFiles } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { fileUrl } from "@/lib/storage";
import type { AnswerFileRow, AnswerSetSummary } from "@/lib/types";
import { formatDate } from "@/lib/utils";

/** 한 장에 담을 최대 페이지 수. 메모리 보호를 위해 넘으면 자른다. */
const MAX_SHEETS = 400;
/** PDF 한 페이지를 그릴 때의 최대 가로 픽셀. */
const PDF_TARGET_WIDTH = 1500;

interface PrintSheet {
  key: string;
  image: string;
  header: {
    title: string;
    meta: string;
    caption: string;
  } | null;
}

interface PrintIssue {
  title: string;
  message: string;
}

interface PrintDialogProps {
  open: boolean;
  /** 인쇄할 답지 id 목록(목록에 보이는 순서). */
  ids: string[];
  onClose: () => void;
}

function setMeta(set: AnswerSetSummary): string {
  return [
    set.class_name,
    set.student_name,
    set.category_name,
    set.answer_date ? formatDate(set.answer_date) : null,
    set.worksheet_name,
    set.worksheet_number ? `No.${set.worksheet_number}` : null,
    set.chapter,
    set.status === "completed" ? "완료" : "미완료",
  ]
    .filter(Boolean)
    .join(" · ");
}

async function renderPdfFile(
  pdfjs: typeof import("pdfjs-dist"),
  file: AnswerFileRow,
  set: AnswerSetSummary,
  isCancelled: () => boolean,
  onPage: (sheet: PrintSheet) => void,
): Promise<void> {
  const task = pdfjs.getDocument({ url: fileUrl(file.storage_path) });
  try {
    const doc = await task.promise;
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      if (isCancelled()) return;
      const page = await doc.getPage(pageNumber);
      try {
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2.6, PDF_TARGET_WIDTH / Math.max(1, base.width));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("PDF 페이지를 그릴 화면을 만들지 못했습니다.");

        await page.render({ canvasContext: context, viewport, canvas }).promise;
        onPage({
          key: `${set.id}:${file.id}:${pageNumber}`,
          image: canvas.toDataURL("image/jpeg", 0.86),
          header:
            pageNumber === 1
              ? {
                  title: set.title,
                  meta: setMeta(set),
                  caption: `${file.original_filename} 페이지 ${pageNumber}/${doc.numPages}`,
                }
              : null,
        });
      } finally {
        // 큰 PDF는 페이지 캐시를 바로 풀어 메모리를 아낀다.
        page.cleanup();
      }
    }
  } finally {
    void task.destroy().catch(() => undefined);
  }
}

async function preloadImage(url: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("이미지를 불러오지 못했습니다."));
    image.src = url;
  });
}

export function PrintDialog({ open, ids, onClose }: PrintDialogProps) {
  const [mounted, setMounted] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [sheets, setSheets] = useState<PrintSheet[]>([]);
  const [issues, setIssues] = useState<PrintIssue[]>([]);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const cancelRef = useRef(false);

  const key = useMemo(() => ids.join("|"), [ids]);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open || ids.length === 0) return;
    cancelRef.current = false;
    let cancelled = false;
    const isCancelled = () => cancelled || cancelRef.current;

    setPreparing(true);
    setSheets([]);
    setIssues([]);
    setMessage("답지 정보를 불러오는 중…");
    setDone(0);
    setTotal(0);
    setTruncated(false);

    (async () => {
      const collected: PrintSheet[] = [];
      const problems: PrintIssue[] = [];
      let skipped = false;
      let processed = 0;

      const push = (sheet: PrintSheet) => {
        if (collected.length >= MAX_SHEETS) {
          skipped = true;
          return;
        }
        collected.push(sheet);
      };

      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        for (const id of ids) {
          if (isCancelled()) return;
          let set: AnswerSetSummary | null = null;
          let files: AnswerFileRow[] = [];
          try {
            set = await getAnswerSetDetail(id);
            files = await listFiles(id);
          } catch (caught) {
            problems.push({ title: id, message: friendlyError(caught) });
            continue;
          }

          setTotal((value) => value + Math.max(1, files.length));
          const label = set.title;
          setMessage(`‘${label}’ 준비 중…`);

          if (files.length === 0) {
            problems.push({ title: label, message: "첨부된 파일이 없습니다." });
            processed += 1;
            setDone(processed);
            continue;
          }

          const ordered = [...files].sort((a, b) => a.sort_order - b.sort_order);
          for (const file of ordered) {
            if (isCancelled()) return;
            setMessage(
              file.mime_type === "application/pdf"
                ? `‘${label}’ · ${file.original_filename} 그리는 중…`
                : `‘${label}’ · ${file.original_filename} 준비 중…`,
            );

            try {
              if (file.mime_type === "application/pdf") {
                await renderPdfFile(pdfjs, file, set, isCancelled, push);
              } else {
                const url = fileUrl(file.storage_path);
                await preloadImage(url);
                if (isCancelled()) return;
                push({
                  key: `${set.id}:${file.id}`,
                  image: url,
                  header: {
                    title: set.title,
                    meta: setMeta(set),
                    caption: file.original_filename,
                  },
                });
              }
            } catch (caught) {
              problems.push({
                title: `${label} · ${file.original_filename}`,
                message: friendlyError(caught),
              });
            }

            processed += 1;
            setDone(processed);
            if (collected.length >= MAX_SHEETS) {
              skipped = true;
              break;
            }
          }

          if (skipped) break;
        }

        if (isCancelled()) return;
        setSheets(collected);
        setIssues(problems);
        setTruncated(skipped);
        setMessage(
          collected.length === 0
            ? "인쇄할 페이지가 없습니다."
            : `인쇄 준비 완료 · ${collected.length}페이지`,
        );
      } catch (caught) {
        if (!isCancelled()) {
          setIssues((prev) => [
            ...prev,
            { title: "PDF 도구", message: friendlyError(caught) },
          ]);
          setMessage("인쇄 준비 중 문제가 생겼습니다.");
        }
      } finally {
        if (!cancelled) setPreparing(false);
      }
    })();

    return () => {
      cancelled = true;
      cancelRef.current = true;
    };
  }, [open, ids, key]);

  function handleClose() {
    cancelRef.current = true;
    onClose();
  }

  function handlePrint() {
    if (sheets.length === 0) return;
    document.body.classList.add("print-batch");

    const cleanup = () => {
      document.body.classList.remove("print-batch");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);

    try {
      window.print();
    } finally {
      // 브라우저가 afterprint를 보내지 않는 경우를 대비한 안전장치.
      window.setTimeout(cleanup, 60_000);
    }
  }

  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;

  const doc =
    mounted && sheets.length > 0
      ? createPortal(
          <div className="print-doc" aria-hidden>
            {sheets.map((sheet) => (
              <section className="print-sheet" key={sheet.key}>
                {sheet.header ? (
                  <header className="print-sheet-header">
                    <h1>{sheet.header.title}</h1>
                    {sheet.header.meta ? <p>{sheet.header.meta}</p> : null}
                    <p className="print-sheet-caption">{sheet.header.caption}</p>
                  </header>
                ) : null}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sheet.image} alt="" />
              </section>
            ))}
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <Modal
        open={open}
        onClose={handleClose}
        size="md"
        title="인쇄"
        description="선택한 답지의 모든 페이지를 A4 한 장씩 준비합니다."
        footer={
          <>
            <Button variant="secondary" onClick={handleClose}>
              닫기
            </Button>
            <Button
              variant="primary"
              icon="printer"
              onClick={handlePrint}
              disabled={preparing || sheets.length === 0}
            >
              {sheets.length > 0 ? `${sheets.length}페이지 인쇄` : "인쇄"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2.5 rounded-xl border border-line bg-slate-50 px-3 py-3">
            {preparing ? (
              <Spinner className="h-4 w-4 text-brand-600" />
            ) : (
              <Icon
                name={sheets.length > 0 ? "check-circle" : "alert"}
                className={sheets.length > 0 ? "h-4 w-4 text-emerald-600" : "h-4 w-4 text-amber-500"}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium text-ink">{message || "준비 중…"}</p>
              <p className="mt-0.5 text-[11.5px] text-subtle">
                답지 {ids.length}개 · {sheets.length}페이지
                {total > 0 ? ` · ${done}/${total} 파일` : ""}
              </p>
            </div>
          </div>

          {preparing ? (
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-brand-500 transition-all"
                style={{ width: `${percent}%` }}
              />
            </div>
          ) : null}

          {issues.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
              <p className="text-[12px] font-semibold text-amber-800">
                {issues.length}개 파일은 인쇄에서 빠졌습니다.
              </p>
              <ul className="mt-1 max-h-28 space-y-0.5 overflow-y-auto text-[11.5px] leading-relaxed text-amber-700">
                {issues.map((issue) => (
                  <li key={`${issue.title}:${issue.message}`}>
                    · {issue.title} — {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {truncated ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-700">
              한 번에 {MAX_SHEETS}페이지까지만 인쇄합니다. 나머지는 선택을 나눠 인쇄해 주세요.
            </p>
          ) : null}

          <p className="text-[11.5px] leading-relaxed text-subtle">
            인쇄 창에서 용지 크기 A4, 여백 기본값을 권장합니다. 페이지마다 답지 제목과 정보가 머리말로
            들어갑니다.
          </p>
        </div>
      </Modal>
      {doc}
    </>
  );
}
