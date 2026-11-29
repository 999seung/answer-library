interface ErrorPayload {
  message?: string;
  code?: string;
}

/**
 * 로컬 저장소/파일 오류를 사용자가 이해할 수 있는 한국어 문장으로 바꾼다.
 * (부분 실패를 숨기지 않기 위해, 매핑되지 않은 오류도 원문을 함께 보여준다.)
 */
export class DataError extends Error {
  readonly code?: string;
  readonly raw: unknown;

  constructor(raw: unknown) {
    super(friendlyError(raw));
    this.name = "DataError";
    this.raw = raw;
    this.code = (raw as ErrorPayload | null)?.code;
  }
}

export function friendlyError(error: unknown): string {
  if (!error) return "알 수 없는 오류가 발생했습니다.";
  if (error instanceof DataError) return error.message;
  if (error instanceof Error) return error.message || "알 수 없는 오류가 발생했습니다.";

  const payload = error as ErrorPayload;
  const code = payload.code ?? "";
  const raw = payload.message ?? "";

  if (raw.includes("Failed to fetch") || raw.includes("NetworkError")) {
    return "로컬 저장 서버에 연결하지 못했습니다. 앱을 다시 시작한 뒤 시도해 주세요.";
  }

  switch (code) {
    case "ENOSPC":
      return "디스크 공간이 부족합니다. 필요 없는 파일을 정리한 뒤 다시 시도해 주세요.";
    case "EACCES":
    case "EPERM":
      return "파일을 저장할 권한이 없습니다. data 폴더의 권한을 확인해 주세요.";
    case "FILE_TOO_LARGE":
      return "파일 용량이 허용 한도(25MB)를 초과했습니다.";
    case "BAD_MIME":
      return "허용되지 않는 파일 형식입니다. 이미지(JPG/PNG/WEBP/GIF) 또는 PDF만 올릴 수 있습니다.";
    case "SET_NOT_FOUND":
    case "FILE_NOT_FOUND":
      return "대상 자료를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다.";
    default:
      break;
  }

  return raw || "요청을 처리하지 못했습니다.";
}
