import { Readable } from "node:stream";
import { ApiError } from "@/lib/server/errors";
import { buildDownloadArchive } from "@/lib/server/download";
import { zipStoreChunks } from "@/lib/server/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ExportPayload {
  setIds?: unknown;
  title?: unknown;
}

async function readPayload(request: Request): Promise<ExportPayload> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    return (await request.json()) as ExportPayload;
  }

  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    const form = await request.formData();
    const raw = form.get("payload");
    if (typeof raw !== "string") {
      throw new ApiError("다운로드 요청을 읽지 못했습니다.", "BAD_REQUEST", 400);
    }
    return JSON.parse(raw) as ExportPayload;
  }

  throw new ApiError("다운로드 요청 형식이 올바르지 않습니다.", "BAD_REQUEST", 400);
}

function fail(message: string, code: string, status: number) {
  return Response.json({ error: { message, code } }, { status });
}

function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function POST(request: Request) {
  try {
    const payload = await readPayload(request);
    const setIds = Array.isArray(payload.setIds)
      ? payload.setIds.filter((value): value is string => typeof value === "string" && value.length > 0)
      : [];
    const title = typeof payload.title === "string" ? payload.title : undefined;

    const archive = await buildDownloadArchive({ setIds, title });
    const stream = Readable.toWeb(
      Readable.from(zipStoreChunks(archive.entries), { objectMode: false }),
    ) as unknown as ReadableStream;

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": contentDisposition(archive.archiveName),
        "Content-Length": String(archive.contentLength),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Archive-Sets": String(archive.setCount),
        "X-Archive-Files": String(archive.fileCount),
        "X-Archive-Missing": String(archive.missingCount),
      },
    });
  } catch (caught) {
    if (caught instanceof ApiError) {
      return fail(caught.message, caught.code, caught.status);
    }
    if (caught instanceof SyntaxError) {
      return fail("다운로드 요청을 읽지 못했습니다.", "BAD_REQUEST", 400);
    }

    console.error("[export] ZIP 생성 실패", caught);
    const message =
      caught instanceof Error && caught.message
        ? caught.message
        : "압축 파일을 만들지 못했습니다.";
    return fail(message, "APP_ERROR", 500);
  }
}
