export const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB (버킷 제한과 동일)

export const ACCEPTED_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
] as const;

export const ACCEPT_ATTR = ".jpg,.jpeg,.png,.webp,.gif,.pdf,image/jpeg,image/png,image/webp,image/gif,application/pdf";

const HEIC_EXT = /\.(heic|heif)$/i;

export type FileKind = "image" | "pdf" | "other";

export function fileKind(mime: string): FileKind {
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  return "other";
}

/** 통과하면 null, 문제가 있으면 사용자 메시지를 반환한다. */
export function validateFile(file: File): string | null {
  if (HEIC_EXT.test(file.name)) {
    return `"${file.name}" — HEIC/HEIF 사진은 지원하지 않습니다. JPG나 PNG로 변환해 주세요.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" — 빈 파일은 업로드할 수 없습니다.`;
  }
  if (file.size > MAX_FILE_SIZE) {
    return `"${file.name}" — 25MB를 넘습니다. (${(file.size / 1024 / 1024).toFixed(1)}MB)`;
  }

  const mime = file.type || mimeFromName(file.name);
  if (!ACCEPTED_MIME.includes(mime as (typeof ACCEPTED_MIME)[number])) {
    return `"${file.name}" — 이미지(JPG/PNG/WEBP/GIF) 또는 PDF만 업로드할 수 있습니다.`;
  }
  return null;
}

export function mimeFromName(name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "pdf":
      return "application/pdf";
    default:
      return "";
  }
}

export function resolveMime(file: File): string {
  return file.type || mimeFromName(file.name);
}

/** SHA-256 체크섬(중복 파일 감지용). */
export async function sha256File(file: File): Promise<string | null> {
  try {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

/** 이미지 썸네일을 만든다(JPEG). 실패해도 업로드는 계속 진행한다. */
export async function makeThumbnail(file: File, maxSize = 480): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.82),
    );
  } catch {
    return null;
  }
}

/** PDF 페이지 수를 읽는다(실패 시 null). */
export async function readPdfPageCount(file: File): Promise<number | null> {
  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const data = new Uint8Array(await file.arrayBuffer());
    const task = pdfjs.getDocument({ data });
    const doc = await task.promise;
    const count = doc.numPages;
    await task.destroy();
    return count;
  } catch {
    return null;
  }
}
