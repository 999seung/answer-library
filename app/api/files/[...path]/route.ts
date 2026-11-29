import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { getDb, resolveStoredPath } from "@/lib/server/db";
import { ACCEPTED_MIME, MAX_FILE_SIZE } from "@/lib/files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EXT_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
};

function notFound() {
  return Response.json(
    { error: { message: "파일을 찾을 수 없습니다.", code: "FILE_NOT_FOUND" } },
    { status: 404 },
  );
}

function bad(message: string, code: string, status = 400) {
  return Response.json({ error: { message, code } }, { status });
}

/** URL 경로 조각 → 저장 폴더 안의 실제 경로. `answer-sets/...` 밖은 허용하지 않는다. */
function locate(segments: string[]): string | null {
  if (segments[0] !== "answer-sets") return null;
  return resolveStoredPath(segments);
}

function detectMime(storedPath: string, filePath: string): string {
  const row = getDb()
    .prepare(
      "select mime_type from answer_files where storage_path = ? or thumbnail_path = ? limit 1",
    )
    .get(storedPath, storedPath) as { mime_type?: string } | undefined;

  if (row?.mime_type) return row.mime_type;
  return EXT_MIME[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params;
  const filePath = locate(segments);
  if (!filePath) return notFound();

  let stat: Awaited<ReturnType<typeof fsp.stat>>;
  try {
    stat = await fsp.stat(/* turbopackIgnore: true */ filePath);
  } catch {
    return notFound();
  }
  if (!stat.isFile()) return notFound();

  const mime = detectMime(segments.join("/"), filePath);
  const baseHeaders = {
    "Content-Type": mime,
    "Cache-Control": "private, max-age=3600",
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
  };

  // PDF.js는 큰 PDF를 부분(Range) 요청으로 읽는다. 범위를 그대로 처리해 준다.
  const range = request.headers.get("range");
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (match) {
    const size = stat.size;
    let start = match[1] ? Number(match[1]) : 0;
    let end = match[2] ? Number(match[2]) : size - 1;

    if (!match[1] && match[2]) {
      // bytes=-500 처럼 끝에서부터 요청한 경우
      const suffix = Number(match[2]);
      start = Math.max(0, size - suffix);
      end = size - 1;
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
      return new Response(null, {
        status: 416,
        headers: { ...baseHeaders, "Content-Range": `bytes */${size}` },
      });
    }

    end = Math.min(end, size - 1);
    const stream = Readable.toWeb(
      fs.createReadStream(/* turbopackIgnore: true */ filePath, { start, end }),
    ) as ReadableStream<Uint8Array>;

    return new Response(stream, {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Length": String(end - start + 1),
        "Content-Range": `bytes ${start}-${end}/${size}`,
      },
    });
  }

  const stream = Readable.toWeb(
    fs.createReadStream(/* turbopackIgnore: true */ filePath),
  ) as ReadableStream<Uint8Array>;

  return new Response(stream, {
    headers: {
      ...baseHeaders,
      "Content-Length": String(stat.size),
    },
  });
}

export async function PUT(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  const filePath = locate(segments);
  if (!filePath) return bad("저장할 수 없는 경로입니다.", "BAD_PATH", 400);

  const mime = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!ACCEPTED_MIME.includes(mime as (typeof ACCEPTED_MIME)[number])) {
    return bad(
      "허용되지 않는 파일 형식입니다. 이미지(JPG/PNG/WEBP/GIF) 또는 PDF만 올릴 수 있습니다.",
      "BAD_MIME",
      415,
    );
  }

  const buffer = Buffer.from(await request.arrayBuffer());
  if (buffer.byteLength === 0) return bad("빈 파일은 올릴 수 없습니다.", "EMPTY_FILE", 400);
  if (buffer.byteLength > MAX_FILE_SIZE) {
    return bad(
      `파일 용량이 너무 큽니다. 한 파일당 최대 ${MAX_FILE_SIZE / 1024 / 1024}MB까지 가능합니다.`,
      "FILE_TOO_LARGE",
      413,
    );
  }

  try {
    await fsp.mkdir(/* turbopackIgnore: true */ path.dirname(filePath), { recursive: true });
    await fsp.writeFile(/* turbopackIgnore: true */ filePath, buffer);
  } catch (caught) {
    const code = (caught as NodeJS.ErrnoException).code ?? "WRITE_FAILED";
    const message =
      code === "ENOSPC"
        ? "디스크 공간이 부족해 파일을 저장하지 못했습니다."
        : "파일을 저장하지 못했습니다. data 폴더의 권한과 남은 공간을 확인해 주세요.";
    return bad(message, code, 500);
  }

  return Response.json({ data: { path: segments.join("/"), size: buffer.byteLength } });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params;
  const filePath = locate(segments);
  if (!filePath) return bad("지울 수 없는 경로입니다.", "BAD_PATH", 400);

  try {
    await fsp.unlink(/* turbopackIgnore: true */ filePath);
  } catch (caught) {
    const code = (caught as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") {
      return bad("파일을 지우지 못했습니다. 잠시 후 다시 시도해 주세요.", code ?? "DELETE_FAILED", 500);
    }
  }

  return new Response(null, { status: 204 });
}
