"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { Badge, Button, Input, Modal, Spinner } from "@/components/ui";
import { getDashboardStats } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import type { DashboardStats } from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";

type StudentFilter = "all" | "open" | "done";

const FILTERS: Array<{ key: StudentFilter; label: string }> = [
  { key: "all", label: "전체" },
  { key: "open", label: "미완료" },
  { key: "done", label: "완료" },
];

function percent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((completed / total) * 100);
}

function n(value: number): string {
  return value.toLocaleString("ko-KR");
}

interface DashboardDialogProps {
  open: boolean;
  /** 바깥 목록이 바뀌면 통계도 다시 불러온다. */
  version: number;
  onClose: () => void;
  onOpenClass: (id: string) => void;
  onOpenStudent: (id: string) => void;
  onOpenSet: (id: string) => void;
}

export function DashboardDialog({
  open,
  version,
  onClose,
  onOpenClass,
  onOpenStudent,
  onOpenSet,
}: DashboardDialogProps) {
  const [data, setData] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [filter, setFilter] = useState<StudentFilter>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);

    getDashboardStats()
      .then((value) => {
        if (!active) return;
        setData(value);
        setError(null);
      })
      .catch((caught) => {
        if (!active) return;
        setError(friendlyError(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, version, nonce]);

  const students = useMemo(() => {
    if (!data) return [];
    const term = query.trim().toLowerCase();

    return data.students.filter((student) => {
      if (filter === "open" && student.incomplete === 0) return false;
      if (filter === "done" && (student.total === 0 || student.incomplete > 0)) return false;
      if (!term) return true;
      return `${student.name} ${student.className ?? ""}`.toLowerCase().includes(term);
    });
  }, [data, filter, query]);

  const overall = data ? percent(data.totals.completed, data.totals.sets) : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="학습 현황"
      description="완료 표시를 기준으로 집계합니다. 휴지통에 있는 답지는 제외됩니다."
      footer={
        <>
          <span className="mr-auto hidden text-[11.5px] text-subtle sm:block">
            {data
              ? `첨부 파일 ${n(data.totals.files)}개 · ${formatBytes(data.totals.bytes)}`
              : ""}
          </span>
          <Button
            variant="secondary"
            icon="restore"
            onClick={() => setNonce((value) => value + 1)}
            loading={loading}
          >
            새로고침
          </Button>
          <Button variant="primary" onClick={onClose}>
            닫기
          </Button>
        </>
      }
    >
      {error ? (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[12.5px] text-red-700">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{error}</span>
        </div>
      ) : null}

      {!data && loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted">
          <Spinner /> 학습 현황을 계산하는 중…
        </div>
      ) : null}

      {!data && !loading && !error ? (
        <div className="py-16 text-center text-[13px] text-muted">표시할 자료가 없습니다.</div>
      ) : null}

      {data ? (
        <div className="space-y-5">
          {/* ── 전체 완료율 ── */}
          <section className="rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 via-white to-white p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-[12px] font-semibold text-brand-700">
                  <Icon name="chart" className="h-3.5 w-3.5" /> 전체 완료율
                </p>
                <p className="mt-1 text-[36px] font-bold leading-none tracking-tight text-ink">
                  {overall}%
                </p>
              </div>
              <div className="text-right text-[12px] leading-relaxed text-muted">
                <p>
                  <span className="font-semibold text-emerald-600">{n(data.totals.completed)}개</span>{" "}
                  완료
                </p>
                <p>
                  <span className="font-semibold text-slate-500">{n(data.totals.incomplete)}개</span>{" "}
                  남음
                </p>
              </div>
            </div>

            <Progress
              value={overall}
              tone={overall === 100 ? "success" : "brand"}
              className="mt-3 h-2"
            />

            <div className="mt-3 grid grid-cols-3 gap-2">
              <MiniStat label="전체 답지" value={n(data.totals.sets)} />
              <MiniStat label="완료" value={n(data.totals.completed)} tone="success" />
              <MiniStat label="미완료" value={n(data.totals.incomplete)} tone="warning" />
            </div>
          </section>

          {/* ── 요약 ── */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatCard icon="users" label="반" value={n(data.totals.classes)} />
            <StatCard icon="user" label="학생" value={n(data.totals.students)} />
            <StatCard icon="folder" label="카테고리" value={n(data.totals.categories)} />
            <StatCard icon="trash" label="휴지통" value={n(data.totals.trash)} />
          </div>

          {/* ── 반별 ── */}
          <section>
            <SectionHeader title="반별 현황" hint={`${n(data.classes.length)}개 반`} />
            {data.classes.length === 0 ? (
              <EmptyLine text="아직 등록된 반이 없습니다. 왼쪽 탐색창에서 반을 추가해 보세요." />
            ) : (
              <div className="space-y-0.5">
                {data.classes.map((cls) => {
                  const pct = percent(cls.completed, cls.total);
                  const done = cls.total > 0 && cls.completed === cls.total;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => onOpenClass(cls.id)}
                      className="w-full rounded-xl border border-transparent px-2.5 py-2 text-left transition-colors hover:border-line hover:bg-slate-50"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-ink">
                          <Icon name="users" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate">{cls.name}</span>
                          <span className="shrink-0 text-[11px] font-normal text-subtle">
                            학생 {n(cls.studentCount)}명
                          </span>
                        </span>
                        <span className="shrink-0 text-[12px] tabular-nums text-muted">
                          <span className="font-semibold text-ink">{n(cls.completed)}</span>/
                          {n(cls.total)} · {pct}%
                        </span>
                      </div>
                      <Progress
                        value={pct}
                        tone={done ? "success" : "brand"}
                        className="mt-1.5"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── 학생별 ── */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader title="학생별 현황" hint={`${n(students.length)}명 표시`} />
              <div className="flex gap-0.5 rounded-lg bg-slate-100 p-0.5">
                {FILTERS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilter(item.key)}
                    className={cn(
                      "rounded-md px-2 py-0.5 text-[11.5px] font-medium transition-colors",
                      filter === item.key
                        ? "bg-white text-ink shadow-sm"
                        : "text-muted hover:text-ink",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative mt-2">
              <Icon
                name="search"
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="학생·반 이름으로 찾기"
                className="h-8 pl-8 text-[12.5px]"
                aria-label="학생 검색"
              />
            </div>

            <div className="thin-scroll mt-1.5 max-h-[300px] space-y-0.5 overflow-y-auto pr-0.5">
              {students.length === 0 ? (
                <EmptyLine text="조건에 맞는 학생이 없습니다." />
              ) : (
                students.map((student) => {
                  const pct = percent(student.completed, student.total);
                  const done = student.total > 0 && student.completed === student.total;
                  return (
                    <button
                      key={student.id}
                      type="button"
                      onClick={() => onOpenStudent(student.id)}
                      className="flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-[13px] font-medium text-ink">
                            {student.name}
                          </span>
                          {student.className ? (
                            <Badge tone="neutral" className="shrink-0">
                              {student.className}
                            </Badge>
                          ) : (
                            <Badge tone="warning" className="shrink-0">
                              반 미지정
                            </Badge>
                          )}
                          {!student.active ? (
                            <Badge tone="neutral" className="shrink-0">
                              비활성
                            </Badge>
                          ) : null}
                        </div>
                        <Progress
                          value={pct}
                          tone={done ? "success" : "warning"}
                          className="mt-1 h-1"
                        />
                      </div>
                      <div className="w-[74px] shrink-0 text-right text-[12px] tabular-nums text-muted">
                        <span className="font-semibold text-ink">{n(student.completed)}</span>/
                        {n(student.total)}
                        <span className="ml-1 inline-block w-8 text-right">{pct}%</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* ── 카테고리별 ── */}
          <section>
            <SectionHeader title="카테고리별" hint="등록된 답지 기준" />
            {data.categories.length === 0 ? (
              <EmptyLine text="카테고리가 없습니다." />
            ) : (
              <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {data.categories.map((category) => {
                  const pct = percent(category.completed, category.total);
                  const done = category.total > 0 && category.completed === category.total;
                  return (
                    <div key={category.id}>
                      <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                        <span className="min-w-0 truncate font-medium text-slate-700">
                          {category.name}
                        </span>
                        <span className="shrink-0 tabular-nums text-subtle">
                          {n(category.completed)}/{n(category.total)}
                        </span>
                      </div>
                      <Progress
                        value={pct}
                        tone={done ? "success" : "brand"}
                        className="mt-1 h-1"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── 최근 완료 ── */}
          {data.recent.length > 0 ? (
            <section>
              <SectionHeader title="최근 완료" hint="최근에 완료 표시한 답지" />
              <div className="divide-y divide-line rounded-xl border border-line">
                {data.recent.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenSet(item.id)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-slate-50"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                      <Icon name="check" className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-ink">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-subtle">
                        {[item.className, item.studentName].filter(Boolean).join(" · ") || "반·학생 미지정"}
                        {" · "}
                        {new Date(item.updatedAt).toLocaleDateString("ko-KR")}
                      </span>
                    </span>
                    <Icon name="chevron-right" className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                  </button>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

/* ─────────────────────────── 작은 조각들 ─────────────────────────── */

function Progress({
  value,
  tone = "brand",
  className,
}: {
  value: number;
  tone?: "brand" | "success" | "warning";
  className?: string;
}) {
  const color =
    tone === "success" ? "bg-emerald-500" : tone === "warning" ? "bg-amber-400" : "bg-brand-500";

  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-slate-100", className)}>
      <div
        className={cn("h-full rounded-full transition-[width] duration-300", color)}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

function MiniStat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "success" | "warning";
}) {
  return (
    <div className="rounded-lg bg-white/70 px-2 py-1.5 text-center ring-1 ring-slate-900/5">
      <p className="text-[10.5px] font-medium text-subtle">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-[15px] font-bold tabular-nums",
          tone === "success" ? "text-emerald-600" : tone === "warning" ? "text-amber-600" : "text-ink",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: "users" | "user" | "folder" | "trash";
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        <Icon name={icon} className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] text-subtle">{label}</span>
        <span className="block text-[15px] font-bold leading-tight text-ink tabular-nums">
          {value}
        </span>
      </span>
    </div>
  );
}

function SectionHeader({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-2 flex items-baseline gap-2">
      <h3 className="text-[13.5px] font-semibold text-ink">{title}</h3>
      {hint ? <span className="text-[11px] text-subtle">{hint}</span> : null}
    </div>
  );
}

function EmptyLine({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[12px] text-subtle">
      {text}
    </p>
  );
}
