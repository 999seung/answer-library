import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { ApiError } from "@/lib/server/errors";
import { beginRestore, endRestore, restoreBackupZip } from "@/lib/server/backup";
import { DATA_DIR } from "@/lib/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 4_000_000_000;

function fail(message: string, code: string, status: number) {
  return Response.json({ error: { message, code } }, { status });
}

export async function POST(request: Request) {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("zip") && !contentType.includes("octet-stream")) {
    return fail("ZIP 백업 파일만 복원할 수 있습니다.", "BAD_TYPE", 415);
  }

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) {
    return fail("백업 파일이 너무 큽니다. (4GB 이하)", "TOO_LARGE", 413);
  }

  if (!beginRestore()) {
    return fail("이미 복원 작업이 진행 중입니다. 잠시 후 다시 시도해 주세요.", "RESTORE_BUSY", 409);
  }

  const tempDir = path.join(DATA_DIR, ".tmp");
  const uploadPath = path.join(tempDir, `upload-${crypto.randomUUID()}.zip`);
  fs.mkdirSync(tempDir, { recursive: true });

  try {
    if (!request.body) {
      throw new ApiError("백업 파일을 받지 못했습니다.", "EMPTY_UPLOAD", 400);
    }

    const handle = fs.openSync(uploadPath, "w");
    let bytes = 0;
    try {
      for await (const chunk of Readable.fromWeb(request.body as never)) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
        bytes += buffer.length;
        if (bytes > MAX_UPLOAD_BYTES) {
          throw new ApiError("백업 파일이 너무 큽니다. (4GB 이하)", "TOO_LARGE", 413);
        }
        fs.writeSync(handle, buffer);
      }
    } finally {
      fs.closeSync(handle);
    }

    if (bytes === 0) {
      throw new ApiError("빈 파일은 복원할 수 없습니다.", "EMPTY_UPLOAD", 400);
    }

    const result = restoreBackupZip(uploadPath);
    return Response.json({ data: result });
  } catch (caught) {
    try {
      fs.unlinkSync(uploadPath);
    } catch {
      /* 이미 지워졌으면 무시한다. */
    }

    if (caught instanceof ApiError) {
      return fail(caught.message, caught.code, caught.status);
    }
    console.error("[backup] 복원 실패", caught);
    return fail(
      caught instanceof Error && caught.message
        ? caught.message
        : "백업을 복원하지 못했습니다.",
      "APP_ERROR",
      500,
    );
  } finally {
    endRestore();
  }
}
