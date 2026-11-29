/**
 * 로컬 저장소 도우미.
 * 실제 파일은 이 컴퓨터의 `data/files/answer-sets/...` 에 저장되고,
 * 브라우저는 `/api/files/...` 주소로 읽고 쓴다.
 */

export function originalPath(answerSetId: string, fileId: string): string {
  return `answer-sets/${answerSetId}/${fileId}`;
}

export function thumbPath(answerSetId: string, fileId: string): string {
  return `answer-sets/${answerSetId}/thumbs/${fileId}.jpg`;
}

export function fileUrl(path: string): string {
  return `/api/files/${path
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;
}

/** 예전 코드와 호출 형태를 맞추기 위해 남겨 둔 이름. 로컬 경로를 그대로 돌려준다. */
export async function getSignedUrl(path: string): Promise<string> {
  return fileUrl(path);
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    if (body.error?.message) return body.error.message;
  } catch {
    /* 응답 본문이 JSON이 아니면 기본 문구를 쓴다. */
  }
  return `파일 요청에 실패했습니다. (${response.status})`;
}

export async function uploadObject(
  path: string,
  body: Blob | File,
  contentType: string,
): Promise<void> {
  const response = await fetch(fileUrl(path), {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body,
  });

  if (!response.ok) throw new Error(await errorMessage(response));
}

/** 파일을 지운다. 일부만 실패해도 예외를 던지지 않고 실패 목록을 돌려준다. */
export async function removeObjects(paths: string[]): Promise<string[]> {
  const failed: string[] = [];

  for (const path of paths.filter(Boolean)) {
    try {
      const response = await fetch(fileUrl(path), { method: "DELETE" });
      if (!response.ok && response.status !== 404) failed.push(path);
    } catch {
      failed.push(path);
    }
  }

  return failed;
}
