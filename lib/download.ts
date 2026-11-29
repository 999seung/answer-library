"use client";

/**
 * 숨은 iframe으로 폼을 보내 ZIP 다운로드를 시작한다.
 * fetch로 받아 Blob을 만들면 큰 압축 파일이 메모리에 올라가므로 브라우저에 맡긴다.
 */
export function downloadAnswerSets(input: { setIds: string[]; title: string }): void {
  const frameName = "__answer_library_download_frame";
  let frame = document.querySelector<HTMLIFrameElement>(`iframe[name="${frameName}"]`);

  if (!frame) {
    frame = document.createElement("iframe");
    frame.name = frameName;
    frame.title = "다운로드 처리";
    frame.style.display = "none";
    document.body.appendChild(frame);
  }

  const form = document.createElement("form");
  form.method = "POST";
  form.action = "/api/export";
  form.target = frameName;
  form.style.display = "none";

  const payload = document.createElement("input");
  payload.type = "hidden";
  payload.name = "payload";
  payload.value = JSON.stringify(input);
  form.appendChild(payload);

  document.body.appendChild(form);
  form.submit();
  window.setTimeout(() => form.remove(), 2000);
}
