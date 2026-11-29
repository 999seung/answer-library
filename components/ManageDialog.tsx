"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Badge, Button, Field, Input, Modal, Select, Spinner, useToast } from "@/components/ui";
import {
  createCategory,
  createClass,
  createStudent,
  deleteCategory,
  deleteStudent,
  deleteClass,
  exportLibraryJson,
  getStorageStats,
  renameClass,
  setCategoryArchived,
  setClassArchived,
  setStudentClass,
  updateCategory,
  updateCategoryOrders,
  updateStudent,
} from "@/lib/api";
import { downloadBackup, restoreBackup, type RestoreResult } from "@/lib/backup";
import { friendlyError } from "@/lib/errors";
import type { Catalogs, TreeSet } from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";

type Tab = "classes" | "students" | "categories" | "storage";

type PendingDelete =
  | { kind: "class"; id: string; name: string; students: number; sets: number }
  | { kind: "student"; id: string; name: string; sets: number }
  | { kind: "category"; id: string; name: string; sets: number };

interface ManageDialogProps {
  open: boolean;
  catalogs: Catalogs;
  treeSets: TreeSet[];
  initialTab?: Tab;
  onClose: () => void;
  onChanged: () => void;
}

export function ManageDialog({
  open,
  catalogs,
  treeSets,
  initialTab = "classes",
  onClose,
  onChanged,
}: ManageDialogProps) {
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [busy, setBusy] = useState(false);

  const [newClassName, setNewClassName] = useState("");
  const [newStudentName, setNewStudentName] = useState("");
  const [newStudentClass, setNewStudentClass] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");

  const [pending, setPending] = useState<PendingDelete | null>(null);
  const [reassign, setReassign] = useState("");
  const [stats, setStats] = useState<{ sets: number; files: number; bytes: number } | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState(0);
  const [restoreResult, setRestoreResult] = useState<RestoreResult | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || tab !== "storage") return;
    let cancelled = false;
    setStats(null);
    setStatsError(null);
    getStorageStats()
      .then((value) => {
        if (!cancelled) setStats(value);
      })
      .catch((caught) => {
        if (!cancelled) setStatsError(friendlyError(caught));
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab]);

  const counts = useMemo(() => {
    const byClass = new Map<string, number>();
    const byStudent = new Map<string, number>();
    const byCategory = new Map<string, number>();
    for (const set of treeSets) {
      if (set.class_id) byClass.set(set.class_id, (byClass.get(set.class_id) ?? 0) + 1);
      if (set.student_id) byStudent.set(set.student_id, (byStudent.get(set.student_id) ?? 0) + 1);
      if (set.category_id) byCategory.set(set.category_id, (byCategory.get(set.category_id) ?? 0) + 1);
    }

    const studentsByClass = new Map<string, number>();
    for (const link of catalogs.classStudents) {
      if (!link.left_at) studentsByClass.set(link.class_id, (studentsByClass.get(link.class_id) ?? 0) + 1);
    }

    const currentClassOf = new Map<string, string>();
    for (const link of catalogs.classStudents) {
      if (!link.left_at) currentClassOf.set(link.student_id, link.class_id);
    }

    return { byClass, byStudent, byCategory, studentsByClass, currentClassOf };
  }, [treeSets, catalogs.classStudents]);

  async function run(action: () => Promise<void>, successMessage?: string) {
    setBusy(true);
    try {
      await action();
      if (successMessage) toast(successMessage, "success");
      onChanged();
    } catch (caught) {
      toast(friendlyError(caught), "error");
    } finally {
      setBusy(false);
    }
  }

  const activeCategories = catalogs.categories.filter((category) => !category.archived_at);

  function moveCategory(id: string, direction: -1 | 1) {
    const index = activeCategories.findIndex((category) => category.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= activeCategories.length) return;

    const next = [...activeCategories];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);

    void run(async () => {
      await updateCategoryOrders(next.map((category, order) => ({ id: category.id, sort_order: (order + 1) * 10 })));
    });
  }

  async function handlePendingConfirm() {
    if (!pending) return;

    if (pending.kind === "class") {
      if (pending.students > 0 || pending.sets > 0) {
        await run(async () => {
          await setClassArchived(pending.id, true);
        }, "반을 보관 처리했습니다. 기존 답지는 그대로 유지됩니다.");
      } else {
        await run(async () => {
          await deleteClass(pending.id);
        }, "반을 삭제했습니다.");
      }
    }

    if (pending.kind === "student") {
      if (pending.sets > 0) {
        await run(async () => {
          await updateStudent(pending.id, { active: false });
        }, "학생을 비활성화했습니다. 기존 답지는 유지됩니다.");
      } else {
        await run(async () => {
          await deleteStudent(pending.id);
        }, "학생을 삭제했습니다.");
      }
    }

    if (pending.kind === "category") {
      if (pending.sets > 0 && !reassign) {
        toast("답지를 옮길 카테고리를 선택해 주세요.", "error");
        return;
      }
      await run(async () => {
        await deleteCategory(pending.id, reassign || null);
      }, pending.sets > 0 ? "답지를 옮기고 카테고리를 삭제했습니다." : "카테고리를 삭제했습니다.");
    }

    setPending(null);
    setReassign("");
  }

  async function handleExport() {
    setExporting(true);
    try {
      const data = await exportLibraryJson();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `answer-library-${new Date().toISOString().slice(0, 10)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast("메타데이터를 JSON으로 내려받았습니다.", "success");
    } catch (caught) {
      toast(friendlyError(caught), "error");
    } finally {
      setExporting(false);
    }
  }

  function handleBackupDownload() {
    setBackupBusy(true);
    downloadBackup();
    window.setTimeout(() => setBackupBusy(false), 4000);
  }

  function handlePickRestore(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setRestoreResult(null);
    setRestoreError(null);
    setRestoreProgress(0);
    if (file && !file.name.toLowerCase().endsWith(".zip")) {
      setRestoreFile(null);
      setRestoreError("ZIP 백업 파일만 선택할 수 있습니다.");
      return;
    }
    setRestoreFile(file);
  }

  async function handleRestore() {
    if (!restoreFile) return;
    const okay = window.confirm(
      "지금 저장된 모든 답지와 파일을 선택한 백업으로 바꿉니다.\n현재 자료는 data\\backups 폴더에 자동으로 보관된 뒤 교체됩니다.\n계속할까요?",
    );
    if (!okay) return;

    setRestoring(true);
    setRestoreError(null);
    setRestoreResult(null);
    setRestoreProgress(0);
    try {
      const result = await restoreBackup(restoreFile, setRestoreProgress);
      setRestoreResult(result);
      toast("백업을 복원했습니다. 화면을 새로 고칩니다.", "success");
      onChanged();
      window.setTimeout(() => window.location.reload(), 1800);
    } catch (caught) {
      setRestoreError(friendlyError(caught));
    } finally {
      setRestoring(false);
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        size="lg"
        title="반 · 학생 · 카테고리 관리"
        description="분류를 정리해도 연결된 답지 파일은 자동으로 삭제되지 않습니다."
        bodyClassName="px-0 py-0"
        footer={
          <Button variant="secondary" onClick={onClose}>
            닫기
          </Button>
        }
      >
        <div className="sticky top-0 z-10 flex gap-0.5 border-b border-line bg-white px-4 pt-1">
          {(
            [
              { value: "classes", label: "반" },
              { value: "students", label: "학생" },
              { value: "categories", label: "카테고리" },
              { value: "storage", label: "저장소" },
            ] as Array<{ value: Tab; label: string }>
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setTab(item.value)}
              className={cn(
                "-mb-px border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors",
                tab === item.value
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-muted hover:text-ink",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="px-4 py-4">
          {/* ── 반 ── */}
          {tab === "classes" ? (
            <div className="space-y-4">
              <div className="flex gap-2">
                <Input
                  value={newClassName}
                  onChange={(event) => setNewClassName(event.target.value)}
                  placeholder="반 이름 (예: 고2 A반)"
                  maxLength={60}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && newClassName.trim()) {
                      const name = newClassName.trim();
                      setNewClassName("");
                      void run(() => createClass(name).then(() => undefined), "반을 추가했습니다.");
                    }
                  }}
                />
                <Button
                  variant="primary"
                  icon="plus"
                  disabled={!newClassName.trim() || busy}
                  onClick={() => {
                    const name = newClassName.trim();
                    setNewClassName("");
                    void run(() => createClass(name).then(() => undefined), "반을 추가했습니다.");
                  }}
                >
                  추가
                </Button>
              </div>

              <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {catalogs.classes.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[12.5px] text-subtle">아직 반이 없습니다.</p>
                ) : null}

                {catalogs.classes.map((cls) => {
                  const archived = Boolean(cls.archived_at);
                  const students = counts.studentsByClass.get(cls.id) ?? 0;
                  const sets = counts.byClass.get(cls.id) ?? 0;
                  return (
                    <div
                      key={cls.id}
                      className={cn(
                        "flex flex-wrap items-center gap-2 px-3 py-2.5",
                        archived ? "bg-slate-50/60" : "bg-white",
                      )}
                    >
                      <input
                        key={cls.name}
                        defaultValue={cls.name}
                        disabled={archived}
                        onBlur={(event) => {
                          const value = event.target.value.trim();
                          if (value && value !== cls.name) {
                            void run(() => renameClass(cls.id, value), "반 이름을 변경했습니다.");
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") event.currentTarget.blur();
                        }}
                        className={cn(
                          "h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-[13.5px] font-medium",
                          "hover:border-line focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15",
                          archived ? "text-subtle" : "text-ink",
                        )}
                      />
                      <Badge tone={archived ? "neutral" : "brand"}>
                        학생 {students} · 답지 {sets}
                      </Badge>
                      {archived ? (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="restore"
                            onClick={() => void run(() => setClassArchived(cls.id, false), "반 보관을 해제했습니다.")}
                          >
                            복원
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="trash"
                            className="text-red-500 hover:bg-red-50 hover:text-red-600"
                            onClick={() =>
                              setPending({ kind: "class", id: cls.id, name: cls.name, students, sets })
                            }
                          >
                            삭제
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="archive"
                            onClick={() =>
                              setPending({ kind: "class", id: cls.id, name: cls.name, students, sets })
                            }
                          >
                            정리
                          </Button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* ── 학생 ── */}
          {tab === "students" ? (
            <div className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={newStudentName}
                  onChange={(event) => setNewStudentName(event.target.value)}
                  placeholder="학생 이름"
                  maxLength={60}
                />
                <Select
                  value={newStudentClass}
                  onChange={(event) => setNewStudentClass(event.target.value)}
                  className="sm:w-44"
                >
                  <option value="">반 미지정</option>
                  {catalogs.classes
                    .filter((cls) => !cls.archived_at)
                    .map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name}
                      </option>
                    ))}
                </Select>
                <Button
                  variant="primary"
                  icon="plus"
                  disabled={!newStudentName.trim() || busy}
                  onClick={() => {
                    const name = newStudentName.trim();
                    const classId = newStudentClass || null;
                    setNewStudentName("");
                    void run(
                      () => createStudent({ name, classId }).then(() => undefined),
                      "학생을 추가했습니다.",
                    );
                  }}
                >
                  추가
                </Button>
              </div>

              <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {catalogs.students.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[12.5px] text-subtle">아직 학생이 없습니다.</p>
                ) : null}

                {catalogs.students.map((student) => {
                  const sets = counts.byStudent.get(student.id) ?? 0;
                  const currentClass = counts.currentClassOf.get(student.id) ?? "";
                  return (
                    <div
                      key={student.id}
                      className={cn(
                        "flex flex-wrap items-center gap-2 px-3 py-2.5",
                        student.active ? "bg-white" : "bg-slate-50/60",
                      )}
                    >
                      <input
                        key={student.name}
                        defaultValue={student.name}
                        onBlur={(event) => {
                          const value = event.target.value.trim();
                          if (value && value !== student.name) {
                            void run(() => updateStudent(student.id, { name: value }), "학생 이름을 변경했습니다.");
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") event.currentTarget.blur();
                        }}
                        className={cn(
                          "h-8 w-32 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-[13.5px] font-medium",
                          "hover:border-line focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15",
                          student.active ? "text-ink" : "text-subtle line-through decoration-slate-300",
                        )}
                      />

                      <Select
                        value={currentClass}
                        onChange={(event) => {
                          const classId = event.target.value || null;
                          void run(() => setStudentClass(student.id, classId), "반 소속을 변경했습니다.");
                        }}
                        className="h-8 w-36 text-[12.5px]"
                      >
                        <option value="">반 미지정</option>
                        {catalogs.classes
                          .filter((cls) => !cls.archived_at)
                          .map((cls) => (
                            <option key={cls.id} value={cls.id}>
                              {cls.name}
                            </option>
                          ))}
                      </Select>

                      <Badge tone="neutral">답지 {sets}</Badge>

                      <Button
                        size="sm"
                        variant="ghost"
                        icon={student.active ? "eye" : "restore"}
                        onClick={() =>
                          void run(
                            () => updateStudent(student.id, { active: !student.active }),
                            student.active ? "학생을 비활성화했습니다." : "학생을 다시 활성화했습니다.",
                          )
                        }
                      >
                        {student.active ? "비활성" : "활성"}
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        className="text-red-500 hover:bg-red-50 hover:text-red-600"
                        onClick={() =>
                          setPending({ kind: "student", id: student.id, name: student.name, sets })
                        }
                      >
                        삭제
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* ── 카테고리 ── */}
          {tab === "categories" ? (
            <div className="space-y-4">
              <div className="flex gap-2">
                <Input
                  value={newCategoryName}
                  onChange={(event) => setNewCategoryName(event.target.value)}
                  placeholder="카테고리 이름 (예: 단원평가)"
                  maxLength={60}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && newCategoryName.trim()) {
                      const name = newCategoryName.trim();
                      setNewCategoryName("");
                      void run(() => createCategory(name).then(() => undefined), "카테고리를 추가했습니다.");
                    }
                  }}
                />
                <Button
                  variant="primary"
                  icon="plus"
                  disabled={!newCategoryName.trim() || busy}
                  onClick={() => {
                    const name = newCategoryName.trim();
                    setNewCategoryName("");
                    void run(() => createCategory(name).then(() => undefined), "카테고리를 추가했습니다.");
                  }}
                >
                  추가
                </Button>
              </div>

              <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {catalogs.categories.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[12.5px] text-subtle">아직 카테고리가 없습니다.</p>
                ) : null}

                {catalogs.categories.map((category) => {
                  const archived = Boolean(category.archived_at);
                  const sets = counts.byCategory.get(category.id) ?? 0;
                  return (
                    <div
                      key={category.id}
                      className={cn(
                        "flex flex-wrap items-center gap-2 px-3 py-2.5",
                        archived ? "bg-slate-50/60" : "bg-white",
                      )}
                    >
                      <input
                        key={category.name}
                        defaultValue={category.name}
                        disabled={archived}
                        onBlur={(event) => {
                          const value = event.target.value.trim();
                          if (value && value !== category.name) {
                            void run(() => updateCategory(category.id, { name: value }), "카테고리 이름을 변경했습니다.");
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") event.currentTarget.blur();
                        }}
                        className={cn(
                          "h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-[13.5px] font-medium",
                          "hover:border-line focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15",
                          archived ? "text-subtle" : "text-ink",
                        )}
                      />
                      <Badge tone="neutral">답지 {sets}</Badge>

                      {!archived ? (
                        <div className="flex items-center gap-0.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="chevron-up"
                            className="px-1.5"
                            onClick={() => moveCategory(category.id, -1)}
                            aria-label="위로"
                          >
                            <span className="sr-only">위로</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="chevron-down"
                            className="px-1.5"
                            onClick={() => moveCategory(category.id, 1)}
                            aria-label="아래로"
                          >
                            <span className="sr-only">아래로</span>
                          </Button>
                        </div>
                      ) : null}

                      {archived ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="restore"
                          onClick={() =>
                            void run(() => setCategoryArchived(category.id, false), "카테고리 보관을 해제했습니다.")
                          }
                        >
                          복원
                        </Button>
                      ) : null}

                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        className="text-red-500 hover:bg-red-50 hover:text-red-600"
                        onClick={() =>
                          setPending({ kind: "category", id: category.id, name: category.name, sets })
                        }
                      >
                        삭제
                      </Button>
                    </div>
                  );
                })}
              </div>

              <p className="flex items-start gap-1.5 text-[11.5px] leading-relaxed text-subtle">
                <Icon name="info" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                카테고리에 답지가 연결되어 있으면, 삭제 전에 다른 카테고리로 옮겨야 합니다. 자료는 자동으로
                지워지지 않습니다.
              </p>
            </div>
          ) : null}

          {/* ── 저장소 ── */}
          {tab === "storage" ? (
            <div className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-3">
                <StatCard label="답지 폴더" value={stats ? `${stats.sets}개` : "—"} />
                <StatCard label="첨부 파일" value={stats ? `${stats.files}개` : "—"} />
                <StatCard label="사용 용량" value={stats ? formatBytes(stats.bytes) : "—"} />
              </div>

              {statsError ? (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
                  {statsError}
                </p>
              ) : null}
              {!stats && !statsError ? (
                <div className="flex items-center gap-2 text-[12.5px] text-muted">
                  <Spinner /> 저장소 정보를 불러오는 중…
                </div>
              ) : null}

              <div className="rounded-xl border border-line bg-white p-3.5">
                <p className="text-[13px] font-semibold text-ink">전체 백업</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">
                  목록·메모·상태가 담긴 <span className="font-medium text-slate-600">library.db</span>와
                  사진·PDF 원본 폴더를 하나의 ZIP으로 묶어 내려받습니다. 이 파일 하나만 잘 보관하면
                  나중에 그대로 되돌릴 수 있습니다.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    icon="download"
                    loading={backupBusy}
                    onClick={handleBackupDownload}
                  >
                    전체 백업 ZIP 내려받기
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="archive"
                    loading={exporting}
                    onClick={handleExport}
                  >
                    목록 JSON만 내보내기
                  </Button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-subtle">
                  파일이 많으면 ZIP을 만드는 데 잠시 걸립니다. 완료될 때까지 창을 닫지 마세요.
                </p>
              </div>

              <div className="rounded-xl border border-line bg-white p-3.5">
                <p className="text-[13px] font-semibold text-ink">백업에서 복원</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">
                  이 앱에서 내려받은 ZIP을 선택하면 현재 자료를 그 ZIP의 상태로 바꿉니다. 복원 전
                  현재 자료는 <span className="font-medium text-slate-600">data\backups</span> 폴더에
                  자동으로 보관되며, 최근 3개까지 유지됩니다.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,application/zip,application/x-zip-compressed"
                  className="hidden"
                  onChange={handlePickRestore}
                />

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="upload"
                    disabled={restoring}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    ZIP 파일 선택
                  </Button>
                  {restoreFile ? (
                    <span className="min-w-0 flex-1 truncate text-[11.5px] text-muted" title={restoreFile.name}>
                      {restoreFile.name} · {formatBytes(restoreFile.size)}
                    </span>
                  ) : (
                    <span className="text-[11.5px] text-subtle">아직 선택한 파일이 없습니다.</span>
                  )}
                  {restoreFile ? (
                    <Button
                      size="sm"
                      variant="danger"
                      icon="restore"
                      loading={restoring}
                      onClick={() => void handleRestore()}
                    >
                      복원 시작
                    </Button>
                  ) : null}
                </div>

                {restoring ? (
                  <div className="mt-3">
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-brand-500 transition-all"
                        style={{ width: `${Math.max(3, restoreProgress)}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[11.5px] text-subtle">
                      {restoreProgress < 100
                        ? `백업 파일을 올리는 중… ${restoreProgress}%`
                        : "복원 중… 잠시만 기다려 주세요."}
                    </p>
                  </div>
                ) : null}

                {restoreError ? (
                  <p className="mt-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] leading-relaxed text-red-700">
                    {restoreError}
                  </p>
                ) : null}

                {restoreResult ? (
                  <div className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11.5px] leading-relaxed text-emerald-800">
                    <p className="font-semibold">복원을 마쳤습니다.</p>
                    <p className="mt-0.5">
                      답지 {restoreResult.sets}개 · 파일 {restoreResult.files}개 ·{" "}
                      {formatBytes(restoreResult.bytes)}를 되살렸습니다. 화면을 새로 고칩니다.
                    </p>
                    <p className="mt-0.5 text-emerald-700">
                      이전 자료: {restoreResult.safetyPath}
                    </p>
                  </div>
                ) : null}
              </div>

              <div className="rounded-xl border border-line bg-slate-50 p-3.5">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-700">
                  <Icon name="folder" className="h-4 w-4 text-slate-400" /> 저장 위치
                </p>
                <ul className="mt-1.5 space-y-1 text-[11.5px] leading-relaxed text-muted">
                  <li>· 사진·PDF 원본과 썸네일은 data\files 폴더에 있습니다.</li>
                  <li>· 반·학생·카테고리·답지 정보와 메모는 data\library.db 에 있습니다.</li>
                  <li>· 복원 전 자동 보관본은 data\backups 폴더에 쌓입니다.</li>
                  <li>· 인터넷으로 올라가지 않으며, 이 컴퓨터에서만 열립니다.</li>
                </ul>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      {/* 삭제/정리 확인 */}
      <Modal
        open={Boolean(pending)}
        onClose={() => {
          if (!busy) {
            setPending(null);
            setReassign("");
          }
        }}
        size="sm"
        title={
          pending?.kind === "class"
            ? "반 정리"
            : pending?.kind === "student"
              ? "학생 정리"
              : "카테고리 삭제"
        }
        preventClose={busy}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setPending(null);
                setReassign("");
              }}
              disabled={busy}
            >
              취소
            </Button>
            <Button
              variant={pending && (pending.sets > 0 || ("students" in pending && pending.students > 0)) ? "primary" : "danger"}
              loading={busy}
              onClick={handlePendingConfirm}
            >
              {pending?.kind === "class"
                ? pending.students > 0 || pending.sets > 0
                  ? "보관 처리"
                  : "삭제"
                : pending?.kind === "student"
                  ? pending.sets > 0
                    ? "비활성화"
                    : "삭제"
                  : "삭제"}
            </Button>
          </>
        }
      >
        {pending ? (
          <div className="space-y-3 text-[13px] leading-relaxed text-muted">
            <p className="font-semibold text-ink">{pending.name}</p>

            {pending.kind === "class" ? (
              pending.students > 0 || pending.sets > 0 ? (
                <>
                  <p>
                    이 반에는 학생 {pending.students}명, 답지 {pending.sets}개가 연결되어 있습니다. 영구
                    삭제하면 자료를 잃을 수 있어 <span className="font-medium text-ink">보관 처리</span>를
                    권장합니다.
                  </p>
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12px]">
                    보관하면 목록에서 숨겨지고, 답지와 파일은 그대로 유지됩니다. 필요하면 관리 화면에서 다시
                    복원할 수 있습니다.
                  </p>
                </>
              ) : (
                <p>연결된 학생이나 답지가 없습니다. 이 반을 삭제할까요?</p>
              )
            ) : null}

            {pending.kind === "student" ? (
              pending.sets > 0 ? (
                <>
                  <p>
                    이 학생의 답지 {pending.sets}개가 남아 있습니다. 영구 삭제 대신{" "}
                    <span className="font-medium text-ink">비활성화</span>하면 과거 답지를 그대로 보관할 수
                    있습니다.
                  </p>
                </>
              ) : (
                <p>연결된 답지가 없습니다. 이 학생을 삭제할까요?</p>
              )
            ) : null}

            {pending.kind === "category" ? (
              pending.sets > 0 ? (
                <>
                  <p>
                    이 카테고리에 답지 {pending.sets}개가 연결되어 있습니다. 자료를 잃지 않도록 이동할
                    카테고리를 선택해 주세요.
                  </p>
                  <Field label="이동할 카테고리" required>
                    <Select value={reassign} onChange={(event) => setReassign(event.target.value)}>
                      <option value="">선택</option>
                      {activeCategories
                        .filter((category) => category.id !== pending.id)
                        .map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                    </Select>
                  </Field>
                  {activeCategories.filter((category) => category.id !== pending.id).length === 0 ? (
                    <p className="text-[12px] text-amber-700">
                      이동할 다른 카테고리가 없습니다. 먼저 새 카테고리를 만들어 주세요.
                    </p>
                  ) : null}
                </>
              ) : (
                <p>연결된 답지가 없습니다. 이 카테고리를 삭제할까요?</p>
              )
            ) : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-white px-3.5 py-3">
      <p className="text-[11.5px] font-medium text-subtle">{label}</p>
      <p className="mt-0.5 text-[17px] font-bold tabular-nums text-ink">{value}</p>
    </div>
  );
}
