// pdfjs-dist 워커 파일을 public 폴더로 복사한다.
// (번들러마다 워커 경로 처리가 달라서, 정적 파일로 두는 편이 가장 안정적이다.)
import { copyFile, mkdir, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs");
const targetDir = join(root, "public");
const target = join(targetDir, "pdf.worker.min.mjs");

try {
  await access(source);
} catch {
  console.log("[copy-pdf-worker] pdfjs-dist가 아직 설치되지 않았습니다. 건너뜁니다.");
  process.exit(0);
}

await mkdir(targetDir, { recursive: true });
await copyFile(source, target);
console.log("[copy-pdf-worker] public/pdf.worker.min.mjs 준비 완료");
