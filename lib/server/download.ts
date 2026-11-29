import fsp from "node:fs/promises";
import { getDb, resolveStoredPath } from "@/lib/server/db";
import { ApiError } from "@/lib/server/errors";
import {
  estimateZipSize,
  type ZipDataEntry,
  type ZipEntry,
  type ZipFileEntry,
} from "@/lib/server/zip";

type Row = Record<string, unknown>;

export const MAX_DOWNLOAD_SETS = 500;
const MAX_FILES = 8000;
const MAX_TOTAL_BYTES = 3_600_000_000; // ZIP32(4GB) 여유 한도

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Windows에서도 안전한 폴더/파일 이름 조각으로 바꾼다. */
function safeSegment(input: string, fallback: string, maxLength = 80): string {
  let value = String(input ?? "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "");

  if (!value) value = fallback;
  if (RESERVED.test(value)) value = `_${value}`;
  if (value.length > maxLength) value = value.slice(0, maxLength).trim();
  return value || fallback;
}

function uniqueName(base: string, used: Set<string>): string {
  let candidate = base;
  let index = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base} (${index})`;
    index += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

function nullableText(value: unknown): string | null {
  return value == null ? null : String(value);
}

export interface DownloadSet {
  id: string;
  title: string;
  studentName: string | null;
  className: string | null;
  categoryName: string | null;
  answerDate: string | null;
  worksheetName: string | null;
  worksheetNumber: string | null;
  chapter: string | null;
  status: "completed" | "incomplete";
  memo: string | null;
}

interface DownloadFile {
  id: string;
  answerSetId: string;
  originalFilename: string;
  storagePath: string;
  fileSize: number;
}

export interface DownloadArchive {
  archiveName: string;
  entries: ZipEntry[];
  setCount: number;
  fileCount: number;
  missingCount: number;
  totalBytes: number;
  contentLength: number;
}

function collectSets(setIds: string[]): {
  sets: DownloadSet[];
  files: Map<string, DownloadFile[]>;
} {
  const db = getDb();
  const placeholders = setIds.map(() => "?").join(", ");

  const setRows = db
    .prepare(
      `select a.id,
              a.title,
              a.answer_date,
              a.worksheet_name,
              a.worksheet_number,
              a.chapter,
              a.status,
              a.memo,
              s.name as student_name,
              k.name as class_name,
              c.name as category_name
         from answer_sets a
         left join students s         on s.id = a.student_id
         left join classes k          on k.id = a.class_id
         left join answer_categories c on c.id = a.category_id
        where a.id in (${placeholders}) and a.deleted_at is null`,
    )
    .all(...setIds) as Row[];

  const fileRows = db
    .prepare(
      `select id, answer_set_id, original_filename, storage_path, file_size
         from answer_files
        where answer_set_id in (${placeholders})
        order by sort_order asc, created_at asc`,
    )
    .all(...setIds) as Row[];

  const setMap = new Map<string, DownloadSet>();
  for (const row of setRows) {
    setMap.set(text(row.id), {
      id: text(row.id),
      title: text(row.title) || "제목 없음",
      studentName: nullableText(row.student_name),
      className: nullableText(row.class_name),
      categoryName: nullableText(row.category_name),
      answerDate: nullableText(row.answer_date),
      worksheetName: nullableText(row.worksheet_name),
      worksheetNumber: nullableText(row.worksheet_number),
      chapter: nullableText(row.chapter),
      status: row.status === "completed" ? "completed" : "incomplete",
      memo: nullableText(row.memo),
    });
  }

  const files = new Map<string, DownloadFile[]>();
  for (const row of fileRows) {
    const setId = text(row.answer_set_id);
    const list = files.get(setId) ?? [];
    list.push({
      id: text(row.id),
      answerSetId: setId,
      originalFilename: text(row.original_filename) || text(row.id),
      storagePath: text(row.storage_path),
      fileSize: Number(row.file_size ?? 0),
    });
    files.set(setId, list);
  }

  // 사용자가 선택한 순서를 유지한다.
  const ordered = setIds
    .map((id) => setMap.get(id))
    .filter((set): set is DownloadSet => Boolean(set));

  return { sets: ordered, files };
}

function makeManifest(
  sets: DownloadSet[],
  fileCounts: Map<string, number>,
  missingCount: number,
): string {
  const now = new Date();
  const lines: string[] = [
    "\uFEFF수학 답지 라이브러리 - 내보내기",
    `만든 시각: ${now.toLocaleString("ko-KR")}`,
    `포함 답지: ${sets.length}개 · 파일: ${sets.reduce((sum, set) => sum + (fileCounts.get(set.id) ?? 0), 0)}개`,
    "",
  ];

  if (missingCount > 0) {
    lines.push(`※ 원본을 찾지 못한 파일 ${missingCount}개는 ZIP에서 제외되었습니다.`, "");
  }

  sets.forEach((set, index) => {
    lines.push(`${index + 1}. ${set.title}`);
    if (set.className) lines.push(`   반: ${set.className}`);
    if (set.studentName) lines.push(`   학생: ${set.studentName}`);
    if (set.categoryName) lines.push(`   카테고리: ${set.categoryName}`);
    if (set.answerDate) lines.push(`   학습일: ${set.answerDate}`);
    if (set.worksheetName) lines.push(`   학습지: ${set.worksheetName}`);
    if (set.worksheetNumber) lines.push(`   번호: ${set.worksheetNumber}`);
    if (set.chapter) lines.push(`   단원: ${set.chapter}`);
    lines.push(`   상태: ${set.status === "completed" ? "완료" : "미완료"}`);
    lines.push(`   파일: ${fileCounts.get(set.id) ?? 0}개`);
    if (set.memo?.trim()) {
      const memo = set.memo.trim().replace(/\r?\n/g, " ");
      lines.push(`   메모: ${memo.length > 300 ? `${memo.slice(0, 300)}…` : memo}`);
    }
    lines.push("");
  });

  lines.push("이 파일은 수학 답지 라이브러리의 로컬 자료를 ZIP으로 묶은 것입니다.");
  return lines.join("\r\n");
}

export async function buildDownloadArchive(input: {
  setIds: string[];
  title?: string;
}): Promise<DownloadArchive> {
  const uniqueIds = Array.from(new Set(input.setIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new ApiError("다운로드할 답지를 선택해 주세요.", "NO_SELECTION", 400);
  }
  if (uniqueIds.length > MAX_DOWNLOAD_SETS) {
    throw new ApiError(
      `한 번에 ${MAX_DOWNLOAD_SETS.toLocaleString("ko-KR")}개 답지까지만 내려받을 수 있습니다. 범위를 나누어 주세요.`,
      "TOO_MANY_SETS",
      413,
    );
  }
  const setIds = uniqueIds;

  const { sets, files } = collectSets(setIds);
  if (sets.length === 0) {
    throw new ApiError(
      "다운로드할 답지를 찾지 못했습니다. 이미 삭제되었거나 휴지통에 있을 수 있습니다.",
      "SET_NOT_FOUND",
      404,
    );
  }

  const folderTitle = safeSegment(input.title ?? "답지 모음", "답지 모음", 60);
  const usedFolders = new Set<string>([folderTitle.toLowerCase()]);
  const entries: ZipEntry[] = [];
  const fileCounts = new Map<string, number>();
  const includedSets: DownloadSet[] = [];
  let missingCount = 0;
  let totalBytes = 0;
  let fileCount = 0;

  for (const set of sets) {
    const setFiles = files.get(set.id) ?? [];
    if (setFiles.length === 0) continue;

    const candidate = safeSegment(
      `${String(includedSets.length + 1).padStart(2, "0")}. ${set.title}`,
      "답지",
      70,
    );
    const setFolder = uniqueName(candidate, usedFolders);
    const usedFiles = new Set<string>();
    let added = 0;

    for (const file of setFiles) {
      const segments = file.storagePath.split("/").filter(Boolean);
      const filePath = resolveStoredPath(segments);
      if (!filePath) {
        missingCount += 1;
        continue;
      }

      let size: number;
      try {
        const stat = await fsp.stat(/* turbopackIgnore: true */ filePath);
        if (!stat.isFile()) throw new Error("not a file");
        size = stat.size;
      } catch {
        missingCount += 1;
        continue;
      }

      if (fileCount >= MAX_FILES) {
        throw new ApiError(
          `한 번에 ${MAX_FILES.toLocaleString("ko-KR")}개까지만 내려받을 수 있습니다. 범위를 나누어 주세요.`,
          "TOO_MANY_FILES",
          413,
        );
      }

      totalBytes += size;
      if (totalBytes > MAX_TOTAL_BYTES) {
        throw new ApiError(
          "한 번에 내려받을 수 있는 용량(약 3.6GB)을 넘었습니다. 반이나 학생 단위로 나누어 받아 주세요.",
          "ARCHIVE_TOO_LARGE",
          413,
        );
      }

      const name = uniqueName(
        `${String(added + 1).padStart(2, "0")}_${safeSegment(file.originalFilename, "file", 90)}`,
        usedFiles,
      );

      const entry: ZipFileEntry = {
        kind: "file",
        filePath,
        entryName: `${folderTitle}/${setFolder}/${name}`,
        size,
      };
      entries.push(entry);
      added += 1;
      fileCount += 1;
    }

    if (added > 0) {
      includedSets.push(set);
      fileCounts.set(set.id, added);
    }
  }

  if (entries.length === 0) {
    throw new ApiError(
      "선택한 답지에 내려받을 파일이 없습니다. 먼저 사진이나 PDF를 등록해 주세요.",
      "NO_FILES",
      404,
    );
  }

  const manifest = makeManifest(includedSets, fileCounts, missingCount);
  const manifestEntry: ZipDataEntry = {
    kind: "data",
    entryName: `${folderTitle}/_목록.txt`,
    data: Buffer.from(manifest, "utf8"),
  };
  const withManifest = [manifestEntry, ...entries];

  const now = new Date();
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  const archiveName = `${folderTitle}_${date}.zip`;
  const contentLength = estimateZipSize(withManifest);

  if (contentLength > 0xffffffff) {
    throw new ApiError(
      "압축 파일이 4GB를 넘어 만들 수 없습니다. 반이나 학생 단위로 나누어 받아 주세요.",
      "ARCHIVE_TOO_LARGE",
      413,
    );
  }

  return {
    archiveName,
    entries: withManifest,
    setCount: includedSets.length,
    fileCount,
    missingCount,
    totalBytes,
    contentLength,
  };
}
