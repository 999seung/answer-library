import fs from "node:fs";
import { Readable } from "node:stream";
import { ApiError } from "@/lib/server/errors";
import { buildBackupArchive } from "@/lib/server/backup";
import { zipStoreChunks } from "@/lib/server/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(message: string, code: string, status: number) {
  return Response.json({ error: { message, code } }, { status });
}

function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function GET() {
  try {
    const archive = buildBackupArchive();

    async function* chunks() {
      try {
        yield* zipStoreChunks(archive.entries);
      } finally {
        try {
          fs.unlinkSync(archive.snapshotPath);
        } catch {
          /* 임시 스냅샷이 이미 없으면 무시한다. */
        }
      }
    }

    const stream = Readable.toWeb(
      Readable.from(chunks(), { objectMode: false }),
    ) as unknown as ReadableStream;

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": contentDisposition(archive.archiveName),
        "Content-Length": String(archive.contentLength),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Backup-Sets": String(archive.setCount),
        "X-Backup-Files": String(archive.fileCount),
      },
    });
  } catch (caught) {
    if (caught instanceof ApiError) {
      return fail(caught.message, caught.code, caught.status);
    }
    console.error("[backup] 백업 생성 실패", caught);
    return fail(
      caught instanceof Error && caught.message
        ? caught.message
        : "백업 파일을 만들지 못했습니다.",
      "APP_ERROR",
      500,
    );
  }
}
