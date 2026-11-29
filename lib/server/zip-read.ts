import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/**
 * 백업 ZIP을 읽는 최소 구현.
 * 우리가 만든 ZIP은 무압축(Store)이지만, 일반 ZIP(Deflate)도 읽을 수 있게 한다.
 */

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;

const MAX_ENTRIES = 20_000;
const MAX_ENTRY_BYTES = 1024 * 1024 * 1024; // 1GB
const MAX_TOTAL_BYTES = 8 * 1024 * 1024 * 1024; // 8GB

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  localOffset: number;
}

function readAt(fd: number, position: number, length: number): Buffer {
  const buffer = Buffer.alloc(length);
  let read = 0;
  while (read < length) {
    const count = fs.readSync(fd, buffer, read, length - read, position + read);
    if (count <= 0) throw new Error("ZIP 파일이 예상보다 짧습니다.");
    read += count;
  }
  return buffer;
}

function findEocd(fd: number, fileSize: number): number {
  const tailSize = Math.min(fileSize, 65_557);
  const tailStart = fileSize - tailSize;
  const tail = readAt(fd, tailStart, tailSize);

  for (let index = tail.length - 22; index >= 0; index -= 1) {
    if (tail.readUInt32LE(index) === EOCD_SIGNATURE) {
      return tailStart + index;
    }
  }
  throw new Error("ZIP 중앙 디렉터리를 찾지 못했습니다. 올바른 ZIP 파일인지 확인해 주세요.");
}

function readEntries(filePath: string): ZipEntry[] {
  const fd = fs.openSync(filePath, "r");
  try {
    const fileSize = fs.fstatSync(fd).size;
    const eocd = readAt(fd, findEocd(fd, fileSize), 22);
    const count = eocd.readUInt16LE(10);
    const directorySize = eocd.readUInt32LE(12);
    const directoryOffset = eocd.readUInt32LE(16);

    if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
      throw new Error("ZIP64 형식은 지원하지 않습니다. 일반 ZIP으로 다시 만들어 주세요.");
    }
    if (count > MAX_ENTRIES) {
      throw new Error(`ZIP 안의 파일이 너무 많습니다. (${MAX_ENTRIES.toLocaleString("ko-KR")}개 초과)`);
    }
    if (directoryOffset + directorySize > fileSize) {
      throw new Error("ZIP 파일이 손상되었습니다.");
    }

    const directory = readAt(fd, directoryOffset, directorySize);
    const entries: ZipEntry[] = [];
    let cursor = 0;

    for (let index = 0; index < count; index += 1) {
      if (cursor + 46 > directory.length || directory.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) {
        throw new Error("ZIP 중앙 디렉터리가 손상되었습니다.");
      }

      const flags = directory.readUInt16LE(cursor + 8);
      const method = directory.readUInt16LE(cursor + 10);
      const compressedSize = directory.readUInt32LE(cursor + 20);
      const size = directory.readUInt32LE(cursor + 24);
      const nameLength = directory.readUInt16LE(cursor + 28);
      const extraLength = directory.readUInt16LE(cursor + 30);
      const commentLength = directory.readUInt16LE(cursor + 32);
      const localOffset = directory.readUInt32LE(cursor + 42);

      const nameBuffer = directory.subarray(cursor + 46, cursor + 46 + nameLength);
      const name = nameBuffer.toString(flags & 0x0800 ? "utf8" : "utf8");

      entries.push({ name, method, compressedSize, size, localOffset });
      cursor += 46 + nameLength + extraLength + commentLength;
    }

    return entries;
  } finally {
    fs.closeSync(fd);
  }
}

function safeTarget(root: string, entryName: string): string | null {
  const normalized = entryName.replace(/\\/g, "/");
  if (!normalized || normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) return null;

  const parts = normalized.split("/").filter((part) => part && part !== ".");
  if (parts.length === 0 || parts.some((part) => part === "..")) return null;

  const rootPath = path.resolve(root);
  const target = path.resolve(rootPath, ...parts);
  if (target !== rootPath && !target.startsWith(rootPath + path.sep)) return null;
  return target;
}

export interface ExtractResult {
  entries: number;
  bytes: number;
}

/** ZIP을 `destination` 폴더에 푼다. 경로 탈출·과도한 크기는 거부한다. */
export function extractZip(filePath: string, destination: string): ExtractResult {
  fs.mkdirSync(destination, { recursive: true });
  const entries = readEntries(filePath);
  const fd = fs.openSync(filePath, "r");
  let extracted = 0;
  let totalBytes = 0;

  try {
    for (const entry of entries) {
      const isDirectory = entry.name.endsWith("/");
      const target = safeTarget(destination, entry.name);
      if (!target) throw new Error(`안전하지 않은 ZIP 경로가 있습니다: ${entry.name}`);

      if (isDirectory) {
        fs.mkdirSync(target, { recursive: true });
        continue;
      }

      if (entry.size > MAX_ENTRY_BYTES || entry.compressedSize > MAX_ENTRY_BYTES) {
        throw new Error(`파일 하나가 너무 큽니다: ${entry.name}`);
      }
      totalBytes += entry.size;
      if (totalBytes > MAX_TOTAL_BYTES) {
        throw new Error("압축을 푼 용량이 너무 큽니다. 백업 파일을 확인해 주세요.");
      }

      const local = readAt(fd, entry.localOffset, 30);
      if (local.readUInt32LE(0) !== 0x04034b50) {
        throw new Error(`ZIP 항목이 손상되었습니다: ${entry.name}`);
      }
      const nameLength = local.readUInt16LE(26);
      const extraLength = local.readUInt16LE(28);
      const dataOffset = entry.localOffset + 30 + nameLength + extraLength;
      const compressed = readAt(fd, dataOffset, entry.compressedSize);

      let data: Buffer;
      if (entry.method === 0) {
        data = compressed;
      } else if (entry.method === 8) {
        data = zlib.inflateRawSync(compressed);
      } else {
        throw new Error(`지원하지 않는 압축 방식입니다: ${entry.name}`);
      }

      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
      extracted += 1;
    }
  } finally {
    fs.closeSync(fd);
  }

  return { entries: extracted, bytes: totalBytes };
}
