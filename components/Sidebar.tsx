"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { IconButton } from "@/components/ui";
import { cn, groupBy, sortBy } from "@/lib/utils";
import type { Catalogs, LibraryMode, TreeSet } from "@/lib/types";

const DOTS = [
  "bg-indigo-400",
  "bg-emerald-400",
  "bg-amber-400",
  "bg-rose-400",
  "bg-sky-400",
  "bg-violet-400",
  "bg-teal-400",
  "bg-orange-400",
];

interface SidebarProps {
  catalogs: Catalogs;
  treeSets: TreeSet[];
  mode: LibraryMode;
  selectedSetId: string | null;
  trashCount: number;
  onSelectMode: (mode: LibraryMode) => void;
  onSelectSet: (id: string) => void;
  onAddCategory: () => void;
  onAddClass: () => void;
  onManage: () => void;
  onOpenDashboard: () => void;
  onNavigate?: () => void;
}

interface StudentBranch {
  id: string;
  name: string;
  active: boolean;
  sets: TreeSet[];
}

export function Sidebar({
  catalogs,
  treeSets,
  mode,
  selectedSetId,
  trashCount,
  onSelectMode,
  onSelectSet,
  onAddCategory,
  onAddClass,
  onManage,
  onOpenDashboard,
  onNavigate,
}: SidebarProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const model = useMemo(() => {
    const activeClasses = sortBy(
      catalogs.classes.filter((c) => !c.archived_at),
      (c) => c.sort_order,
    );
    const activeCategories = sortBy(
      catalogs.categories.filter((c) => !c.archived_at),
      (c) => c.sort_order,
    );
    const studentsById = new Map(catalogs.students.map((s) => [s.id, s]));

    const activeMembership = new Map<string, string>();
    for (const link of catalogs.classStudents) {
      if (!link.left_at) activeMembership.set(link.student_id, link.class_id);
    }

    const byCategory = groupBy(treeSets, (s) => s.category_id);
    const byClass = groupBy(treeSets, (s) => s.class_id);
    const byStudent = groupBy(treeSets, (s) => s.student_id);

    const classes = activeClasses.map((cls) => {
      const className = cls.id;
      const memberIds = new Set<string>();
      for (const [studentId, classId] of activeMembership) {
        if (classId === className) memberIds.add(studentId);
      }
      for (const set of byClass.get(className) ?? []) {
        if (set.student_id) memberIds.add(set.student_id);
      }

      const students: StudentBranch[] = [...memberIds]
        .map((id) => {
          const student = studentsById.get(id);
          if (!student) return null;
          const sets = (byStudent.get(id) ?? []).filter((s) => s.class_id === className);
          return {
            id,
            name: student.name,
            active: student.active,
            sets: sortBy(sets, (s) => (s.answer_date ? -new Date(s.answer_date).getTime() : 0)),
          } satisfies StudentBranch;
        })
        .filter((value): value is StudentBranch => Boolean(value))
        .filter((student) => student.active || student.sets.length > 0)
        .sort((a, b) => a.name.localeCompare(b.name, "ko"));

      return {
        id: cls.id,
        name: cls.name,
        count: (byClass.get(cls.id) ?? []).length,
        students,
      };
    });

    const unassigned = sortBy(
      treeSets.filter((s) => s.student_id && !s.class_id),
      (s) => (s.answer_date ? -new Date(s.answer_date).getTime() : 0),
    );

    const categories = activeCategories.map((cat, index) => ({
      id: cat.id,
      name: cat.name,
      count: (byCategory.get(cat.id) ?? []).length,
      dot: DOTS[index % DOTS.length],
      sharedSets: sortBy(
        (byCategory.get(cat.id) ?? []).filter((s) => !s.student_id),
        (s) => (s.answer_date ? -new Date(s.answer_date).getTime() : 0),
      ),
    }));

    return {
      classes,
      categories,
      unassigned,
      total: treeSets.length,
      sharedCount: treeSets.filter((s) => !s.student_id).length,
    };
  }, [catalogs, treeSets]);

  // 현재 보고 있는 항목의 상위 경로를 자동으로 펼친다.
  useEffect(() => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (mode.kind === "class") next.add(`class:${mode.id}`);
      if (mode.kind === "student") {
        const link = catalogs.classStudents.find((l) => l.student_id === mode.id && !l.left_at);
        if (link) {
          next.add(`class:${link.class_id}`);
          next.add(`student:${link.class_id}:${mode.id}`);
        }
      }
      if (mode.kind === "category") next.add(`cat:${mode.id}`);
      if (selectedSetId) {
        const set = treeSets.find((s) => s.id === selectedSetId);
        if (set?.student_id) {
          const link = catalogs.classStudents.find(
            (l) => l.student_id === set.student_id && !l.left_at,
          );
          if (link) {
            next.add(`class:${link.class_id}`);
            next.add(`student:${link.class_id}:${set.student_id}`);
          }
        }
      }
      return next;
    });
  }, [mode, selectedSetId, catalogs.classStudents, treeSets]);

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function pick(nextMode: LibraryMode) {
    onSelectMode(nextMode);
    onNavigate?.();
  }

  function pickSet(id: string) {
    onSelectSet(id);
    onNavigate?.();
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <nav className="thin-scroll flex-1 overflow-y-auto px-2.5 pb-4 pt-3">
        <SectionLabel>탐색</SectionLabel>

        <Row
          icon="layers"
          label="전체 답지"
          count={model.total}
          active={mode.kind === "all"}
          onClick={() => pick({ kind: "all" })}
        />

        <div className="mt-5 flex items-center justify-between px-1.5 pb-1.5">
          <SectionLabel className="px-0 pb-0">카테고리</SectionLabel>
          <IconButton icon="plus" label="카테고리 추가" size="sm" onClick={onAddCategory} />
        </div>

        <div className="space-y-0.5">
          {model.categories.map((category) => {
            const key = `cat:${category.id}`;
            const isOpen = expanded.has(key);
            const hasChildren = category.sharedSets.length > 0;
            return (
              <div key={category.id}>
                <Row
                  icon="folder"
                  label={category.name}
                  count={category.count}
                  active={mode.kind === "category" && mode.id === category.id}
                  dot={category.dot}
                  expandable={hasChildren}
                  expanded={isOpen}
                  onToggle={hasChildren ? () => toggle(key) : undefined}
                  onClick={() => pick({ kind: "category", id: category.id })}
                />
                {isOpen ? (
                  <div className="mb-1 ml-[22px] mt-0.5 space-y-0.5 border-l border-line pl-2.5">
                    {category.sharedSets.map((set) => (
                      <SetRow
                        key={set.id}
                        set={set}
                        active={selectedSetId === set.id}
                        onClick={() => pickSet(set.id)}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}

          {model.categories.length === 0 ? (
            <button
              type="button"
              onClick={onAddCategory}
              className="flex w-full items-center gap-2 rounded-lg border border-dashed border-line px-2.5 py-2 text-[12.5px] text-muted transition-colors hover:border-brand-300 hover:text-brand-700"
            >
              <Icon name="plus" className="h-3.5 w-3.5" />
              첫 카테고리 만들기
            </button>
          ) : null}
        </div>

        <div className="mt-5 flex items-center justify-between px-1.5 pb-1.5">
          <SectionLabel className="px-0 pb-0">반</SectionLabel>
          <IconButton icon="plus" label="반 추가" size="sm" onClick={onAddClass} />
        </div>

        <div className="space-y-0.5">
          {model.classes.map((cls) => {
            const classKey = `class:${cls.id}`;
            const classOpen = expanded.has(classKey);
            return (
              <div key={cls.id}>
                <Row
                  icon="users"
                  label={cls.name}
                  count={cls.count}
                  active={mode.kind === "class" && mode.id === cls.id}
                  expandable={cls.students.length > 0}
                  expanded={classOpen}
                  onToggle={cls.students.length > 0 ? () => toggle(classKey) : undefined}
                  onClick={() => pick({ kind: "class", id: cls.id })}
                />

                {classOpen ? (
                  <div className="mb-1 ml-[22px] mt-0.5 space-y-0.5 border-l border-line pl-2.5">
                    {cls.students.map((student) => {
                      const studentKey = `student:${cls.id}:${student.id}`;
                      const studentOpen = expanded.has(studentKey);
                      return (
                        <div key={student.id}>
                          <Row
                            icon="user"
                            label={student.name}
                            count={student.sets.length}
                            depth={1}
                            muted={!student.active}
                            active={mode.kind === "student" && mode.id === student.id}
                            expandable={student.sets.length > 0}
                            expanded={studentOpen}
                            onToggle={
                              student.sets.length > 0 ? () => toggle(studentKey) : undefined
                            }
                            onClick={() => pick({ kind: "student", id: student.id })}
                          />
                          {studentOpen ? (
                            <div className="my-0.5 ml-[18px] space-y-0.5 border-l border-line pl-2">
                              {student.sets.map((set) => (
                                <SetRow
                                  key={set.id}
                                  set={set}
                                  active={selectedSetId === set.id}
                                  onClick={() => pickSet(set.id)}
                                />
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}

          {model.classes.length === 0 ? (
            <button
              type="button"
              onClick={onAddClass}
              className="flex w-full items-center gap-2 rounded-lg border border-dashed border-line px-2.5 py-2 text-[12.5px] text-muted transition-colors hover:border-brand-300 hover:text-brand-700"
            >
              <Icon name="plus" className="h-3.5 w-3.5" />
              첫 반 만들기
            </button>
          ) : null}
        </div>

        {model.unassigned.length > 0 ? (
          <>
            <div className="mt-5 px-1.5 pb-1.5">
              <SectionLabel className="px-0 pb-0">반 미지정 답지</SectionLabel>
            </div>
            <div className="space-y-0.5">
              {model.unassigned.map((set) => (
                <SetRow
                  key={set.id}
                  set={set}
                  active={selectedSetId === set.id}
                  onClick={() => pickSet(set.id)}
                />
              ))}
            </div>
          </>
        ) : null}
      </nav>

      <div className="border-t border-line p-2.5">
        <Row icon="chart" label="학습 현황" onClick={onOpenDashboard} />
        <Row
          icon="trash"
          label="휴지통"
          count={trashCount}
          active={mode.kind === "trash"}
          onClick={() => pick({ kind: "trash" })}
          muted={trashCount === 0}
        />
        <Row icon="settings" label="반·학생·카테고리 관리" onClick={onManage} />

        <div className="mt-2 flex items-center gap-2 rounded-lg border border-line bg-slate-50/70 px-2.5 py-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700">
            <Icon name="folder" className="h-3.5 w-3.5" />
          </div>
          <p className="min-w-0 flex-1 truncate text-[12px] text-muted">
            이 컴퓨터에 저장됨
          </p>
        </div>
      </div>
    </div>
  );
}

function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "px-1.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle",
        className,
      )}
    >
      {children}
    </p>
  );
}

function Row({
  icon,
  label,
  count,
  active = false,
  muted = false,
  depth = 0,
  dot,
  expandable = false,
  expanded = false,
  onToggle,
  onClick,
}: {
  icon?: IconName;
  label: string;
  count?: number;
  active?: boolean;
  muted?: boolean;
  depth?: number;
  dot?: string;
  expandable?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
  onClick: () => void;
}) {
  return (
    <div
      className={cn(
        "group flex items-center rounded-lg transition-colors",
        active ? "bg-brand-50" : "hover:bg-slate-100",
      )}
      style={{ paddingLeft: depth * 2 }}
    >
      {expandable ? (
        <button
          type="button"
          aria-label={expanded ? "접기" : "펼치기"}
          onClick={(event) => {
            event.stopPropagation();
            onToggle?.();
          }}
          className="ml-0.5 flex h-6 w-5 shrink-0 items-center justify-center rounded text-subtle hover:text-ink"
        >
          <Icon
            name={expanded ? "chevron-down" : "chevron-right"}
            className="h-3.5 w-3.5 transition-transform"
          />
        </button>
      ) : (
        <span className="ml-0.5 w-5 shrink-0" />
      )}

      <button
        type="button"
        onClick={onClick}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-2 text-left text-[13px]",
          active ? "font-semibold text-brand-800" : "font-medium text-slate-700",
          muted && !active && "text-slate-400",
        )}
      >
        {dot ? (
          <span className={cn("h-2 w-2 shrink-0 rounded-full", dot)} />
        ) : icon ? (
          <Icon
            name={icon}
            className={cn(
              "h-4 w-4 shrink-0",
              active ? "text-brand-600" : "text-slate-400 group-hover:text-slate-500",
            )}
          />
        ) : null}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {typeof count === "number" && count > 0 ? (
          <span
            className={cn(
              "shrink-0 rounded px-1 text-[10.5px] font-semibold tabular-nums",
              active ? "bg-white/70 text-brand-700" : "text-subtle",
            )}
          >
            {count}
          </span>
        ) : null}
      </button>
    </div>
  );
}

function SetRow({
  set,
  active,
  onClick,
}: {
  set: TreeSet;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={set.title}
      className={cn(
        "flex w-full items-center gap-1.5 rounded-md px-2 py-[5px] text-left text-[12.5px] transition-colors",
        active ? "bg-brand-100/70 font-semibold text-brand-800" : "text-slate-600 hover:bg-slate-100",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          set.status === "completed" ? "bg-emerald-400" : "bg-slate-300",
        )}
      />
      <span className="min-w-0 flex-1 truncate">{set.title}</span>
      {set.worksheet_number ? (
        <span className="shrink-0 text-[10.5px] text-subtle">{set.worksheet_number}</span>
      ) : null}
    </button>
  );
}
