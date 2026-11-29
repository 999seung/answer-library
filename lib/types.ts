export type AnswerStatus = "incomplete" | "completed";

export interface ClassRow {
  id: string;
  name: string;
  sort_order: number;
  created_at: string;
  archived_at: string | null;
}

export interface StudentRow {
  id: string;
  name: string;
  memo: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClassStudentRow {
  id: string;
  class_id: string;
  student_id: string;
  joined_at: string;
  left_at: string | null;
}

export interface CategoryRow {
  id: string;
  name: string;
  sort_order: number;
  created_at: string;
  archived_at: string | null;
}

export interface AnswerFileRow {
  id: string;
  answer_set_id: string;
  original_filename: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
  sort_order: number;
  page_count: number | null;
  thumbnail_path: string | null;
  checksum: string | null;
  created_at: string;
}

export interface AnswerSetRow {
  id: string;
  title: string;
  category_id: string | null;
  student_id: string | null;
  class_id: string | null;
  answer_date: string | null;
  worksheet_name: string | null;
  worksheet_number: string | null;
  chapter: string | null;
  status: AnswerStatus;
  memo: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** search_answer_sets RPC 결과 (조인된 이름 + 파일 개수 포함) */
export interface AnswerSetSummary extends AnswerSetRow {
  category_name: string | null;
  student_name: string | null;
  class_name: string | null;
  file_count: number;
}

/** 사이드바 트리 구성용 최소 정보 */
export interface TreeSet {
  id: string;
  title: string;
  category_id: string | null;
  student_id: string | null;
  class_id: string | null;
  status: AnswerStatus;
  answer_date: string | null;
  worksheet_number: string | null;
}

export type SortKey = "recent" | "oldest" | "title" | "number" | "date" | "date_asc" | "manual";

export type StatusFilter = "all" | "incomplete" | "completed";

/** 여러 답지에 한 번에 적용한 작업 결과. */
export interface BatchResult {
  done: number;
  failed: Array<{ id: string; message: string }>;
}

export type LibraryMode =
  | { kind: "all" }
  | { kind: "category"; id: string }
  | { kind: "class"; id: string }
  | { kind: "student"; id: string }
  | { kind: "trash" };

export interface AnswerSetInput {
  title: string;
  category_id: string | null;
  student_id: string | null;
  class_id: string | null;
  answer_date: string | null;
  worksheet_name: string | null;
  worksheet_number: string | null;
  chapter: string | null;
  memo: string | null;
}

export interface Catalogs {
  classes: ClassRow[];
  students: StudentRow[];
  classStudents: ClassStudentRow[];
  categories: CategoryRow[];
}

/* ─────────────────────────── 학습 현황 대시보드 ─────────────────────────── */

export interface DashboardScope {
  id: string;
  name: string;
  total: number;
  completed: number;
  incomplete: number;
}

export interface DashboardClass extends DashboardScope {
  studentCount: number;
}

export interface DashboardStudent extends DashboardScope {
  classId: string | null;
  className: string | null;
  active: boolean;
}

export interface DashboardCategory {
  id: string;
  name: string;
  total: number;
  completed: number;
}

export interface DashboardRecentItem {
  id: string;
  title: string;
  studentName: string | null;
  className: string | null;
  updatedAt: string;
}

export interface DashboardStats {
  totals: {
    sets: number;
    completed: number;
    incomplete: number;
    students: number;
    classes: number;
    categories: number;
    files: number;
    bytes: number;
    trash: number;
  };
  classes: DashboardClass[];
  students: DashboardStudent[];
  categories: DashboardCategory[];
  recent: DashboardRecentItem[];
}
