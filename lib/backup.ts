"use client";

/** 전체 백업 ZIP(DB + 원본 파일)을 브라우저 다운로드로 시작한다. */
export function downloadBackup(): void {
  window.location.assign("/api/backup");
}

export interface RestoreResult {
  sets: number;
  files: number;
  bytes: number;
  safetyPath: string;
}

/** 백업 ZIP을 서버로 올려 복원한다. 업로드 진행률을 0~100으로 알려 준다. */
export function restoreBackup(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<RestoreResult> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/backup/restore");
    request.setRequestHeader("Content-Type", "application/zip");

    request.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      onProgress?.(Math.round((event.loaded / event.total) * 100));
    };

    request.onload = () => {
      type Body = { data?: RestoreResult; error?: { message?: string } };
      let body: Body | null = null;
      try {
        body = JSON.parse(request.responseText) as Body;
      } catch {
        body = null;
      }

      if (request.status >= 200 && request.status < 300 && body?.data) {
        onProgress?.(100);
        resolve(body.data);
        return;
      }

      reject(
        new Error(
          body?.error?.message ?? `복원에 실패했습니다. (${request.status || "네트워크 오류"})`,
        ),
      );
    };

    request.onerror = () => reject(new Error("복원 파일을 서버로 보내지 못했습니다."));
    request.ontimeout = () => reject(new Error("복원 시간이 초과되었습니다."));
    request.send(file);
  });
}
