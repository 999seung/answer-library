"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Icon } from "@/components/icons";
import { Button, IconButton, Spinner } from "@/components/ui";
import { updateAnswerSet } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { cn } from "@/lib/utils";

type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

export interface MemoHandle {
  flush: () => Promise<void>;
}

interface MemoPanelProps {
  setId: string;
  initialMemo: string | null;
  disabled?: boolean;
  /** inline: 뷰어 아래 고정 높이 / panel: 오른쪽 드로어에 꽉 차게 */
  variant?: "inline" | "panel";
  onClose?: () => void;
}

export const MemoPanel = forwardRef<MemoHandle, MemoPanelProps>(function MemoPanel(
  { setId, initialMemo, disabled = false, variant = "inline", onClose },
  ref,
) {
  const [text, setText] = useState(initialMemo ?? "");
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const savedBySet = useRef<Map<string, string>>(new Map());
  const textRef = useRef(text);
  const idRef = useRef(setId);

  textRef.current = text;
  idRef.current = setId;

  const save = useCallback(async (id: string, value: string) => {
    if (savedBySet.current.get(id) === value) {
      if (idRef.current === id) setStatus((prev) => (prev === "error" ? prev : "idle"));
      return;
    }
    if (idRef.current === id) setStatus("saving");
    try {
      await updateAnswerSet(id, { memo: value });
      savedBySet.current.set(id, value);
      if (idRef.current === id) {
        setStatus("saved");
        setError(null);
        setSavedAt(new Date().toISOString());
      }
    } catch (caught) {
      if (idRef.current === id) {
        setStatus("error");
        setError(friendlyError(caught));
      }
    }
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      flush: async () => {
        await save(idRef.current, textRef.current);
      },
    }),
    [save],
  );

  useEffect(() => {
    setText(initialMemo ?? "");
    if (!savedBySet.current.has(setId)) savedBySet.current.set(setId, initialMemo ?? "");
    setStatus("idle");
    setError(null);
  }, [setId, initialMemo]);

  useEffect(() => {
    if (disabled) return;
    const saved = savedBySet.current.get(setId) ?? "";
    if (text === saved) return;

    setStatus((prev) => (prev === "error" ? prev : "dirty"));
    const timer = window.setTimeout(() => {
      void save(setId, text);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [text, setId, disabled, save]);

  // 페이지를 떠날 때 저장되지 않은 메모를 최대한 남긴다.
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      const id = idRef.current;
      if (textRef.current !== (savedBySet.current.get(id) ?? "")) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  useEffect(
    () => () => {
      const id = idRef.current;
      const value = textRef.current;
      if (value !== (savedBySet.current.get(id) ?? "")) {
        void updateAnswerSet(id, { memo: value }).catch(() => undefined);
      }
    },
    [],
  );

  const statusView = (() => {
    if (disabled) return { tone: "text-subtle", label: "메모 비활성", icon: null };
    switch (status) {
      case "saving":
        return { tone: "text-brand-600", label: "저장 중…", icon: "spinner" as const };
      case "saved":
        return { tone: "text-emerald-600", label: "저장됨", icon: "check" as const };
      case "dirty":
        return { tone: "text-amber-600", label: "저장 대기", icon: "pencil" as const };
      case "error":
        return { tone: "text-red-600", label: "저장 실패", icon: "alert" as const };
      default:
        return {
          tone: "text-subtle",
          label: savedAt ? "자동 저장됨" : variant === "panel" ? "자동 저장" : "입력하면 자동 저장됩니다",
          icon: null,
        };
    }
  })();

  return (
    <section
      className={cn(
        "print-memo-section bg-white",
        variant === "panel"
          ? "flex h-full min-h-0 flex-col px-4 py-3"
          : "shrink-0 border-t border-line px-3 py-2.5 sm:px-5 sm:py-3",
      )}
    >
      <div
        className={cn(
          "print-hide mx-auto flex w-full flex-col",
          variant === "panel" ? "h-full min-h-0 max-w-none" : "h-[150px] max-w-5xl",
        )}
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Icon name="pencil" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <h2 className="whitespace-nowrap text-[12.5px] font-semibold text-ink">이 답지의 메모</h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={cn(
                "flex items-center gap-1 whitespace-nowrap text-[11px] font-medium",
                statusView.tone,
              )}
            >
              {statusView.icon === "spinner" ? (
                <Spinner className="h-3 w-3" />
              ) : statusView.icon ? (
                <Icon name={statusView.icon} className="h-3 w-3" />
              ) : null}
              {statusView.label}
            </span>
            {variant === "inline" ? (
              <span className="hidden text-[11px] tabular-nums text-subtle sm:inline">
                {text.length}자
              </span>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              icon="check"
              disabled={disabled || text === (savedBySet.current.get(setId) ?? "")}
              onClick={() => void save(setId, text)}
            >
              저장
            </Button>
            {onClose ? (
              <IconButton icon="x" label="메모 닫기" size="sm" onClick={onClose} />
            ) : null}
          </div>
        </div>

        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => void save(setId, text)}
          disabled={disabled}
          placeholder="채점 결과, 틀린 문제 번호, 다음에 다시 볼 내용 등을 자유롭게 적어 두세요."
          className="thin-scroll min-h-0 flex-1 w-full resize-none rounded-lg border border-line bg-slate-50/60 px-3 py-2 text-[13px] leading-relaxed text-ink transition-colors placeholder:text-subtle hover:border-line-strong focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15 disabled:bg-slate-50 disabled:text-subtle"
        />

        {status === "error" ? (
          <p className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-red-600">
            <span className="truncate">{error}</span>
            <button
              type="button"
              onClick={() => void save(setId, text)}
              className="shrink-0 font-semibold underline underline-offset-2"
            >
              다시 시도
            </button>
          </p>
        ) : null}
      </div>

      {text.trim() ? (
        <div className="print-memo hidden">
          <h2 className="mb-1.5 text-[12pt] font-semibold text-black">메모</h2>
          <p>{text}</p>
        </div>
      ) : null}
    </section>
  );
});
