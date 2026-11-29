"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Badge, Button, Field, IconButton, Input, Modal, Select, Spinner, Textarea, useToast } from "@/components/ui";
import {
  createAnswerSet,
  deleteFileRow,
  insertFileRow,
  updateAnswerSet,
  updateFileOrders,
} from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import {
  ACCEPT_ATTR,
  MAX_FILE_SIZE,
  fileKind,
  makeThumbnail,
  readPdfPageCount,
  resolveMime,
  sha256File,
  validateFile,
} from "@/lib/files";
import { getSignedUrl, originalPath, removeObjects, thumbPath, uploadObject } from "@/lib/storage";
import type { AnswerFileRow, AnswerSetSummary, Catalogs } from "@/lib/types";
import { cn, formatBytes, groupBy, shortName, todayISO } from "@/lib/utils";

interface ExistingEntry {
  kind: "existing";
  key: string;
  file: AnswerFileRow;
}

interface NewEntry {
  kind: "new";
  key: string;
  file: File;
  previewUrl: string | null;
  status: "ready" | "uploading" | "done" | "error";
  error?: string;
  uploadedId?: string;
}

type Entry = ExistingEntry | NewEntry;

interface FormState {
  title: string;
  categoryId: string;
  classId: string;
  studentId: string;
  answerDate: string;
  worksheetName: string;
  worksheetNumber: string;
  chapter: string;
  memo: string;
}

interface AnswerSetDialogProps {
  open: boolean;
  mode: "create" | "edit";
  editing: AnswerSetSummary | null;
  files: AnswerFileRow[];
  catalogs: Catalogs;
  defaultCategoryId?: string | null;
  defaultClassId?: string | null;
  defaultStudentId?: string | null;
  onClose: () => void;
  onSaved: (setId: string) => void;
  onManageCategories?: () => void;
}

function emptyForm(): FormState {
  return {
    title: "",
    categoryId: "",
    classId: "",
    studentId: "",
    answerDate: todayISO(),
    worksheetName: "",
    worksheetNumber: "",
    chapter: "",
    memo: "",
  };
}

export function AnswerSetDialog({
  open,
  mode,
  editing,
  files,
  catalogs,
  defaultCategoryId,
  defaultClassId,
  defaultStudentId,
  onClose,
  onSaved,
  onManageCategories,
}: AnswerSetDialogProps) {
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [memoDirty, setMemoDirty] = useState(false);
  const [categoryHint, setCategoryHint] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrls = useRef<string[]>([]);
  const dragIndex = useRef<number | null>(null);

  const activeCategories = useMemo(
    () => catalogs.categories.filter((category) => !category.archived_at || category.id === editing?.category_id),
    [catalogs.categories, editing?.category_id],
  );

  const activeStudents = useMemo(
    () => catalogs.students.filter((student) => student.active || student.id === editing?.student_id),
    [catalogs.students, editing?.student_id],
  );

  const activeClasses = useMemo(
    () => catalogs.classes.filter((cls) => !cls.archived_at || cls.id === editing?.class_id),
    [catalogs.classes, editing?.class_id],
  );

  const membersOfClass = useMemo(() => {
    const map = groupBy(
      catalogs.classStudents.filter((link) => !link.left_at),
      (link) => link.class_id,
    );
    const result = new Map<string, Set<string>>();
    for (const [classId, links] of map) {
      result.set(classId, new Set(links.map((link) => link.student_id)));
    }
    return result;
  }, [catalogs.classStudents]);

  const studentOptions = useMemo(() => {
    if (!form.classId) return activeStudents;
    const members = membersOfClass.get(form.classId);
    return activeStudents.filter((student) => members?.has(student.id) || student.id === form.studentId);
  }, [activeStudents, form.classId, form.studentId, membersOfClass]);

  // 다이얼로그를 열 때 초기화
  useEffect(() => {
    if (!open) return;

    if (mode === "edit" && editing) {
      setForm({
        title: editing.title,
        categoryId: editing.category_id ?? "",
        classId: editing.class_id ?? "",
        studentId: editing.student_id ?? "",
        answerDate: editing.answer_date ?? todayISO(),
        worksheetName: editing.worksheet_name ?? "",
        worksheetNumber: editing.worksheet_number ?? "",
        chapter: editing.chapter ?? "",
        memo: editing.memo ?? "",
      });
      setEntries(
        files.map((file) => ({ kind: "existing" as const, key: `e:${file.id}`, file })),
      );
    } else {
      setForm({
        ...emptyForm(),
        categoryId: defaultCategoryId ?? "",
        classId: defaultClassId ?? "",
        studentId: defaultStudentId ?? "",
      });
      setEntries([]);
    }

    setRemovedIds([]);
    setErrors({});
    setProgress(null);
    setCreatedId(null);
    setMemoDirty(false);
    setCategoryHint(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, editing?.id]);

  // 미리보기 URL 정리
  useEffect(() => {
    return () => {
      previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrls.current = [];
    };
  }, []);

  function updateForm(patch: Partial<FormState>) {
    setForm((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });
  }

  function pickClass(classId: string) {
    const members = membersOfClass.get(classId);
    const keepStudent = form.studentId && (!classId || members?.has(form.studentId));
    updateForm({ classId, studentId: keepStudent ? form.studentId : "" });
  }

  function addFiles(incoming: FileList | File[] | null) {
    if (!incoming) return;
    const list = Array.from(incoming);
    if (list.length === 0) return;

    const problems: string[] = [];
    const accepted: File[] = [];
    const signatures = new Set(
      entries
        .filter((entry): entry is NewEntry => entry.kind === "new")
        .map((entry) => `${entry.file.name}:${entry.file.size}:${entry.file.lastModified}`),
    );

    for (const file of list) {
      const problem = validateFile(file);
      if (problem) {
        problems.push(problem);
        continue;
      }
      const signature = `${file.name}:${file.size}:${file.lastModified}`;
      if (signatures.has(signature)) {
        problems.push(`"${file.name}" — 이미 추가된 파일입니다.`);
        continue;
      }
      signatures.add(signature);
      accepted.push(file);
    }

    if (accepted.length > 0) {
      const additions: NewEntry[] = accepted.map((file) => {
        const previewUrl = fileKind(resolveMime(file)) === "image" ? URL.createObjectURL(file) : null;
        if (previewUrl) previewUrls.current.push(previewUrl);
        return {
          kind: "new" as const,
          key: `n:${crypto.randomUUID()}`,
          file,
          previewUrl,
          status: "ready" as const,
        };
      });
      setEntries((prev) => [...prev, ...additions]);
      setErrors((prev) => {
        const next = { ...prev };
        delete next.files;
        return next;
      });
    }

    if (problems.length > 0) {
      toast(problems.slice(0, 2).join(" "), "error");
    }
  }

  function removeEntry(index: number) {
    const entry = entries[index];
    if (!entry) return;
    if (entry.kind === "existing") {
      setRemovedIds((prev) => [...prev, entry.file.id]);
    } else if (entry.previewUrl) {
      URL.revokeObjectURL(entry.previewUrl);
    }
    setEntries((prev) => prev.filter((_, i) => i !== index));
  }

  function moveEntry(index: number, direction: -1 | 1) {
    setEntries((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    setDragActive(false);
    if (event.dataTransfer?.files?.length) addFiles(event.dataTransfer.files);
  }

  async function uploadEntry(answerSetId: string, entry: NewEntry, sortOrder: number) {
    const file = entry.file;
    const mime = resolveMime(file);
    const fileId = crypto.randomUUID();
    const path = originalPath(answerSetId, fileId);
    let thumbStorage: string | null = null;

    patchEntry(entry.key, { status: "uploading", error: undefined });
    try {
      await uploadObject(path, file, mime);
    } catch (caught) {
      const message = friendlyError(caught);
      patchEntry(entry.key, { status: "error", error: message });
      throw new Error(message);
    }

    try {
      const [checksum, thumb, pageCount] = await Promise.all([
        sha256File(file),
        fileKind(mime) === "image" ? makeThumbnail(file) : Promise.resolve(null),
        fileKind(mime) === "pdf" ? readPdfPageCount(file) : Promise.resolve(null),
      ]);

      if (thumb) {
        thumbStorage = thumbPath(answerSetId, fileId);
        await uploadObject(thumbStorage, thumb, "image/jpeg");
      }

      await insertFileRow({
        id: fileId,
        answer_set_id: answerSetId,
        original_filename: file.name,
        storage_path: path,
        mime_type: mime,
        file_size: file.size,
        sort_order: sortOrder,
        page_count: pageCount ?? (fileKind(mime) === "image" ? 1 : null),
        thumbnail_path: thumbStorage,
        checksum,
      });

      patchEntry(entry.key, { status: "done", uploadedId: fileId, error: undefined });
      return fileId;
    } catch (caught) {
      // DB 기록에 실패하면 방금 올린 Storage 객체를 되돌린다.
      await removeObjects([path, thumbStorage].filter((value): value is string => Boolean(value)));
      const message = friendlyError(caught);
      patchEntry(entry.key, { status: "error", error: message });
      throw new Error(message);
    }
  }

  function patchEntry(key: string, patch: Partial<NewEntry>) {
    setEntries((prev) =>
      prev.map((entry) =>
        entry.kind === "new" && entry.key === key ? { ...entry, ...patch } : entry,
      ),
    );
  }

  async function handleSave() {
    if (saving) return;

    const nextErrors: Record<string, string> = {};
    if (!form.title.trim()) nextErrors.title = "답지 제목을 입력해 주세요.";
    if (!form.categoryId) {
      nextErrors.categoryId = "카테고리를 선택해 주세요.";
      setCategoryHint(true);
    }
    if (mode === "create" && entries.length === 0) {
      nextErrors.files = "사진이나 PDF를 1개 이상 추가해 주세요.";
    }
    if (form.classId && !form.studentId) {
      // 반만 지정하는 것은 허용하되, 안내만 한다.
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast("입력하지 않은 항목이 있습니다.", "error");
      return;
    }

    const payload = {
      title: form.title.trim(),
      category_id: form.categoryId || null,
      class_id: form.classId || null,
      student_id: form.studentId || null,
      answer_date: form.answerDate || null,
      worksheet_name: form.worksheetName.trim() || null,
      worksheet_number: form.worksheetNumber.trim() || null,
      chapter: form.chapter.trim() || null,
    };

    setSaving(true);
    let answerSetId = mode === "edit" && editing ? editing.id : createdId;
    const pending = entries.filter(
      (entry): entry is NewEntry => entry.kind === "new" && entry.status !== "done",
    );

    setProgress(pending.length > 0 ? { done: 0, total: pending.length } : null);

    try {
      if (!answerSetId) {
        const created = await createAnswerSet({
          ...payload,
          memo: form.memo.trim() || null,
        });
        answerSetId = created.id;
        setCreatedId(created.id);
      } else {
        const patch: Parameters<typeof updateAnswerSet>[1] = { ...payload };
        if (memoDirty) patch.memo = form.memo.trim() || null;
        await updateAnswerSet(answerSetId, patch);
      }

      for (const id of removedIds) {
        const file = files.find((item) => item.id === id);
        if (file) await deleteFileRow(file);
      }
      if (removedIds.length > 0) setRemovedIds([]);

      let done = 0;
      let failed = 0;
      const uploadedThisRun = new Map<string, string>();
      for (let index = 0; index < entries.length; index += 1) {
        const entry = entries[index];
        if (entry.kind === "existing") continue;
        if (entry.status === "done") {
          done += 1;
          continue;
        }
        try {
          const uploadedId = await uploadEntry(answerSetId, entry, index);
          uploadedThisRun.set(entry.key, uploadedId);
          done += 1;
        } catch {
          failed += 1;
        }
        setProgress({ done: done + failed, total: pending.length });
      }

      // 최종 순서 반영 (화면에 보이는 순서 = 저장 순서)
      const orderUpdates: Array<{ id: string; sort_order: number }> = [];
      entries.forEach((entry, index) => {
        if (entry.kind === "existing") {
          orderUpdates.push({ id: entry.file.id, sort_order: index });
        } else {
          const fileId = uploadedThisRun.get(entry.key) ?? entry.uploadedId;
          if (fileId) orderUpdates.push({ id: fileId, sort_order: index });
        }
      });
      if (orderUpdates.length > 0) await updateFileOrders(orderUpdates);

      if (failed > 0) {
        toast(`${failed}개 파일을 업로드하지 못했습니다. 실패한 항목은 다시 저장해 주세요.`, "error");
        setProgress(null);
        return;
      }

      toast(mode === "create" ? "답지를 등록했습니다." : "답지 정보를 저장했습니다.", "success");
      onSaved(answerSetId);
      onClose();
    } catch (caught) {
      toast(friendlyError(caught), "error");
    } finally {
      setSaving(false);
      setProgress(null);
    }
  }

  const existingCount = entries.filter((entry) => entry.kind === "existing").length;
  const newCount = entries.filter((entry) => entry.kind === "new").length;
  const totalBytes = entries.reduce(
    (sum, entry) => sum + (entry.kind === "existing" ? Number(entry.file.file_size) : entry.file.size),
    0,
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      preventClose={saving}
      size="lg"
      title={mode === "create" ? "답지 추가" : "답지 정보 수정"}
      description={
        mode === "create"
          ? "하나의 답지 폴더에 사진 여러 장과 PDF 여러 개를 함께 담을 수 있습니다."
          : "기본 정보와 파일 구성을 바꿀 수 있습니다. 메모는 뷰어 아래에서도 수정할 수 있습니다."
      }
      footer={
        <>
          <span className="mr-auto hidden text-[12px] text-subtle sm:block">
            파일 {entries.length}개 (기존 {existingCount} · 새 {newCount}) · {formatBytes(totalBytes)}
          </span>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            취소
          </Button>
          <Button variant="primary" icon="check" onClick={handleSave} loading={saving}>
            {mode === "create" ? "등록" : "저장"}
          </Button>
        </>
      }
    >
      <div
        className="space-y-5"
        onPaste={(event) => {
          const pasted = event.clipboardData?.files;
          if (pasted && pasted.length > 0) {
            event.preventDefault();
            addFiles(pasted);
          }
        }}
      >
        <section className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="답지 제목" required error={errors.title} htmlFor="title" className="sm:col-span-2">
              <Input
                id="title"
                value={form.title}
                onChange={(event) => updateForm({ title: event.target.value })}
                placeholder="예: RPM 7번 답지"
                maxLength={200}
                disabled={saving}
              />
            </Field>

            <Field
              label="카테고리"
              required
              error={errors.categoryId}
              hint={
                categoryHint && activeCategories.length === 0 ? (
                  <button
                    type="button"
                    onClick={onManageCategories}
                    className="font-medium text-brand-600 underline underline-offset-2"
                  >
                    카테고리를 먼저 만들어 주세요
                  </button>
                ) : undefined
              }
            >
              <Select
                value={form.categoryId}
                onChange={(event) => updateForm({ categoryId: event.target.value })}
                disabled={saving}
              >
                <option value="">카테고리 선택</option>
                {activeCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="날짜" hint="학습일 또는 등록 기준일">
              <Input
                type="date"
                value={form.answerDate}
                onChange={(event) => updateForm({ answerDate: event.target.value })}
                disabled={saving}
              />
            </Field>

            <Field label="반" hint="학생별 답지일 때 선택">
              <Select
                value={form.classId}
                onChange={(event) => pickClass(event.target.value)}
                disabled={saving}
              >
                <option value="">연결 안 함</option>
                {activeClasses.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="학생" hint="교재 공용 답지는 비워 두세요">
              <Select
                value={form.studentId}
                onChange={(event) => updateForm({ studentId: event.target.value })}
                disabled={saving || studentOptions.length === 0}
              >
                <option value="">학생 없음(공용)</option>
                {studentOptions.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.name}
                    {student.active ? "" : " (비활성)"}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="학습지 이름">
              <Input
                value={form.worksheetName}
                onChange={(event) => updateForm({ worksheetName: event.target.value })}
                placeholder="예: 개념원리 RPM"
                maxLength={120}
                disabled={saving}
              />
            </Field>

            <Field label="학습지 번호" hint="7, 7-1, A-03, 중간고사 2 등 자유 입력">
              <Input
                value={form.worksheetNumber}
                onChange={(event) => updateForm({ worksheetNumber: event.target.value })}
                placeholder="7"
                maxLength={40}
                disabled={saving}
              />
            </Field>

            <Field label="단원 / 범위" className="sm:col-span-2">
              <Input
                value={form.chapter}
                onChange={(event) => updateForm({ chapter: event.target.value })}
                placeholder="예: 삼각함수 연습문제 1~20"
                maxLength={120}
                disabled={saving}
              />
            </Field>

            <Field label="메모" className="sm:col-span-2" hint="뷰어 아래 메모 영역과 같은 내용입니다">
              <Textarea
                rows={2}
                value={form.memo}
                onChange={(event) => {
                  setMemoDirty(true);
                  updateForm({ memo: event.target.value });
                }}
                placeholder="채점 결과나 참고 사항"
                disabled={saving}
              />
            </Field>
          </div>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[13px] font-semibold text-ink">
                파일 <span className="text-brand-600">{entries.length}</span>
              </p>
              <p className="text-[12px] text-subtle">
                이미지 여러 장 또는 PDF · 개당 25MB 이하 · 순서를 바꿀 수 있습니다
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              icon="upload"
              onClick={() => inputRef.current?.click()}
              disabled={saving}
            >
              파일 선택
            </Button>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT_ATTR}
            multiple
            className="hidden"
            onChange={(event) => {
              addFiles(event.target.files);
              event.target.value = "";
            }}
          />

          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => !saving && inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") inputRef.current?.click();
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-5 text-center transition-colors",
              dragActive
                ? "border-brand-400 bg-brand-50/70"
                : "border-line bg-slate-50/60 hover:border-brand-300 hover:bg-brand-50/40",
            )}
          >
            <Icon name="upload" className="h-5 w-5 text-slate-400" />
            <p className="text-[12.5px] font-medium text-slate-600">
              파일을 끌어다 놓거나 클릭해서 선택하세요
            </p>
            <p className="text-[11.5px] text-subtle">스크린샷은 이 창에서 Ctrl+V로 붙여넣을 수 있습니다</p>
          </div>

          {errors.files ? <p className="text-[12px] font-medium text-red-600">{errors.files}</p> : null}

          {progress ? (
            <div className="rounded-lg border border-brand-100 bg-brand-50/60 px-3 py-2">
              <div className="flex items-center justify-between text-[11.5px] font-medium text-brand-800">
                <span className="flex items-center gap-1.5">
                  <Spinner className="h-3 w-3" /> 업로드 중
                </span>
                <span className="tabular-nums">
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white">
                <div
                  className="h-full rounded-full bg-brand-500 transition-all"
                  style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
                />
              </div>
            </div>
          ) : null}

          {entries.length > 0 ? (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {entries.map((entry, index) => (
                <li
                  key={entry.key}
                  draggable={!saving}
                  onDragStart={() => {
                    dragIndex.current = index;
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const from = dragIndex.current;
                    dragIndex.current = null;
                    if (from === null || from === index) return;
                    setEntries((prev) => {
                      const next = [...prev];
                      const [item] = next.splice(from, 1);
                      next.splice(index, 0, item);
                      return next;
                    });
                  }}
                  className="group relative overflow-hidden rounded-lg border border-line bg-white"
                >
                  <EntryThumbnail entry={entry} />

                  <div className="p-2">
                    <p className="truncate text-[11.5px] font-medium text-ink" title={entry.kind === "existing" ? entry.file.original_filename : entry.file.name}>
                      {shortName(entry.kind === "existing" ? entry.file.original_filename : entry.file.name, 24)}
                    </p>
                    <div className="mt-0.5 flex items-center justify-between text-[10.5px] text-subtle">
                      <span>{formatBytes(entry.kind === "existing" ? Number(entry.file.file_size) : entry.file.size)}</span>
                      {entry.kind === "new" && entry.status === "uploading" ? (
                        <span className="flex items-center gap-1 text-brand-600">
                          <Spinner className="h-2.5 w-2.5" /> 업로드
                        </span>
                      ) : entry.kind === "new" && entry.status === "error" ? (
                        <span className="flex items-center gap-0.5 font-medium text-red-600">
                          <Icon name="alert" className="h-2.5 w-2.5" /> 실패
                        </span>
                      ) : entry.kind === "new" ? (
                        <span className="text-amber-600">대기</span>
                      ) : (
                        <span className="text-emerald-600">저장됨</span>
                      )}
                    </div>
                    {entry.kind === "new" && entry.status === "error" && entry.error ? (
                      <p className="mt-1 line-clamp-2 text-[10px] leading-tight text-red-500">{entry.error}</p>
                    ) : null}
                  </div>

                  <div className="absolute right-1 top-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
                    <IconButton
                      icon="chevron-left"
                      label="앞으로"
                      size="sm"
                      disabled={index === 0 || saving}
                      onClick={() => moveEntry(index, -1)}
                      className="h-6 w-6 border border-line bg-white/95 shadow-sm"
                    />
                    <IconButton
                      icon="chevron-right"
                      label="뒤로"
                      size="sm"
                      disabled={index === entries.length - 1 || saving}
                      onClick={() => moveEntry(index, 1)}
                      className="h-6 w-6 border border-line bg-white/95 shadow-sm"
                    />
                    <IconButton
                      icon="x"
                      label="제거"
                      size="sm"
                      disabled={saving}
                      onClick={() => removeEntry(index)}
                      className="h-6 w-6 border border-line bg-white/95 text-red-500 shadow-sm hover:bg-red-50"
                    />
                  </div>

                  <span className="absolute left-1 top-1 rounded bg-slate-900/60 px-1 text-[9.5px] font-semibold text-white">
                    {index + 1}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          {removedIds.length > 0 ? (
            <p className="flex items-center gap-1 text-[11.5px] text-amber-700">
              <Icon name="alert" className="h-3.5 w-3.5" />
              저장하면 기존 파일 {removedIds.length}개가 삭제됩니다.
            </p>
          ) : null}

          {newCount > 0 ? (
            <Badge tone="brand">새 파일 {newCount}개는 저장 시 업로드됩니다</Badge>
          ) : null}
        </section>
      </div>
    </Modal>
  );
}

/* ───────────────────────── 썸네일 ───────────────────────── */

function EntryThumbnail({ entry }: { entry: Entry }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const path = entry.kind === "existing" ? entry.file.thumbnail_path ?? entry.file.storage_path : null;

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    getSignedUrl(path)
      .then((value) => {
        if (!cancelled) setUrl(value);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  const isPdf = entry.kind === "existing" ? entry.file.mime_type === "application/pdf" : fileKind(resolveMime(entry.file)) === "pdf";

  return (
    <div className="relative flex h-24 items-center justify-center overflow-hidden bg-slate-100">
      {isPdf ? (
        <div className="flex flex-col items-center gap-1 text-red-500">
          <Icon name="file-text" className="h-7 w-7" />
          <span className="text-[9.5px] font-bold tracking-wide">PDF</span>
        </div>
      ) : entry.kind === "new" && entry.previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={entry.previewUrl} alt="" className="h-full w-full object-cover" />
      ) : url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <Icon name="image" className="h-6 w-6 text-slate-300" />
      )}
    </div>
  );
}

export { MAX_FILE_SIZE };
