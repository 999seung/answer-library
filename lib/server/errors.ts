/** 로컬 API에서 사용자에게 그대로 보여 줄 수 있는 오류. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = "APP_ERROR", status = 400) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}
