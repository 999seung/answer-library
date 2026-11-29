"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/icons";
import { Button, IconButton } from "@/components/ui";

interface TopBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  onAdd: () => void;
  onOpenSidebar: () => void;
  onManage: () => void;
  onOpenDashboard: () => void;
}

export function TopBar({
  query,
  onQueryChange,
  onAdd,
  onOpenSidebar,
  onManage,
  onOpenDashboard,
}: TopBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  return (
    <header className="print-hide sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-5">
        <IconButton icon="menu" label="탐색창 열기" onClick={onOpenSidebar} className="lg:hidden" />

        <div className="hidden shrink-0 items-center gap-2 lg:flex">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm shadow-brand-600/25">
            <Icon name="book" className="h-4 w-4" />
          </div>
          <span className="text-[14.5px] font-bold tracking-tight text-ink">수학 답지</span>
        </div>

        <div className="relative min-w-0 flex-1 lg:mx-4 lg:max-w-2xl">
          <Icon
            name="search"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="학생, 반, 제목, 학습지 이름·번호, 메모, 날짜 검색"
            className="h-9.5 w-full rounded-lg border border-line bg-slate-50/80 pl-9 pr-16 text-[13px] text-ink transition-colors placeholder:text-subtle hover:border-line-strong focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15"
            aria-label="전역 검색"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              aria-label="검색어 지우기"
              className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <Icon name="x" className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-white px-1.5 py-0.5 text-[10px] font-medium text-subtle sm:block">
              Ctrl K
            </kbd>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="hidden items-center gap-1.5 sm:flex">
            <IconButton icon="chart" label="학습 현황" onClick={onOpenDashboard} />
            <IconButton icon="settings" label="반·학생·카테고리 관리" onClick={onManage} />
            <Button variant="primary" icon="plus" onClick={onAdd} size="md">
              답지 추가
            </Button>
          </div>
          <div className="sm:hidden">
            <IconButton icon="plus" label="답지 추가" onClick={onAdd} variant="primary" />
          </div>
        </div>
      </div>
    </header>
  );
}
