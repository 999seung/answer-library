import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";

/**
 * 외부 라이브러리 없이 ZIP(Store, 무압축)을 만든다.
 * 답지 파일은 이미지/PDF라 재압축 효과가 거의 없으므로 무압축이 빠르고 안전하다.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32Update(state: number, buffer: Buffer): number {
  let value = state;
  for (let i = 0; i < buffer.length; i += 1) {
    value = CRC_TABLE[(value ^ buffer[i]) & 0xff] ^ (value >>> 8);
  }
  return value >>> 0;
}

function crc32(buffer: Buffer): number {
  return (crc32Update(0xffffffff, buffer) ^ 0xffffffff) >>> 0;
}

function dosDateTime(input: Date): { time: number; date: number } {
  const date =
    ((Math.max(1980, input.getFullYear()) - 1980) << 9) |
    ((input.getMonth() + 1) << 5) |
    input.getDate();
  const time =
    (input.getHours() << 11) | (input.getMinutes() << 5) | Math.floor(input.getSeconds() / 2);
  return { time, date };
}

export interface ZipFileEntry {
  kind: "file";
  /** 디스크의 실제 파일 경로 */
  filePath: string;
  /** ZIP 안에서 사용할 경로 (예: `반/01. 답지/01_file.pdf`) */
  entryName: string;
  /** 미리 확인한 파일 크기 (전체 용량 계산용) */
  size: number;
}

export interface ZipDataEntry {
  kind: "data";
  data: Buffer;
  entryName: string;
  mtime?: Date;
}

export type ZipEntry = ZipFileEntry | ZipDataEntry;

/** UTF-8 파일명을 위해 bit 11, 스트리밍 크기 기록을 위해 bit 3을 켠다. */
const FLAGS = 0x0800 | 0x0008;
const VERSION = 20;

function nameBuffer(entryName: string): Buffer {
  return Buffer.from(entryName.replace(/\\/g, "/"), "utf8");
}

/**
 * ZIP 바이트를 순서대로 만들어 내는 비동기 제너레이터.
 * `Readable.from(...)`으로 감싸면 메모리에 전체 ZIP을 올리지 않고 전송할 수 있다.
 */
export async function* zipStoreChunks(entries: ZipEntry[]): AsyncGenerator<Buffer> {
  let offset = 0;
  const central: Buffer[] = [];
  let count = 0;

  const write = (buffer: Buffer) => {
    offset += buffer.length;
  };

  for (const entry of entries) {
    const name = nameBuffer(entry.entryName);
    const mtime =
      entry.kind === "file" ? (await stat(entry.filePath)).mtime : (entry.mtime ?? new Date());
    const { time, date } = dosDateTime(mtime);
    const localOffset = offset;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(VERSION, 4);
    local.writeUInt16LE(FLAGS, 6);
    local.writeUInt16LE(0, 8); // store
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(0, 14); // crc (descriptor)
    local.writeUInt32LE(0, 18); // compressed size (descriptor)
    local.writeUInt32LE(0, 22); // uncompressed size (descriptor)
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    yield local;
    write(local);
    yield name;
    write(name);

    let checksum = 0xffffffff;
    let size = 0;

    if (entry.kind === "data") {
      checksum = crc32Update(checksum, entry.data);
      size = entry.data.length;
      yield entry.data;
      write(entry.data);
    } else {
      const stream = createReadStream(entry.filePath);
      for await (const chunk of stream) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        checksum = crc32Update(checksum, buffer);
        size += buffer.length;
        yield buffer;
        write(buffer);
      }
    }

    const finalCrc = (checksum ^ 0xffffffff) >>> 0;

    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(finalCrc, 4);
    descriptor.writeUInt32LE(size, 8);
    descriptor.writeUInt32LE(size, 12);
    yield descriptor;
    write(descriptor);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(VERSION, 4);
    centralHeader.writeUInt16LE(VERSION, 6);
    centralHeader.writeUInt16LE(FLAGS, 8);
    centralHeader.writeUInt16LE(0, 10); // store
    centralHeader.writeUInt16LE(time, 12);
    centralHeader.writeUInt16LE(date, 14);
    centralHeader.writeUInt32LE(finalCrc, 16);
    centralHeader.writeUInt32LE(size, 20);
    centralHeader.writeUInt32LE(size, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra
    centralHeader.writeUInt16LE(0, 32); // comment
    centralHeader.writeUInt16LE(0, 34); // disk
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(localOffset, 42);

    central.push(centralHeader, name);
    count += 1;
  }

  const centralOffset = offset;
  let centralSize = 0;
  for (const buffer of central) {
    yield buffer;
    centralSize += buffer.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(centralOffset, 16);
  end.writeUInt16LE(0, 20);
  yield end;
}

/** 로컬 헤더 + 파일 + 데이터 설명자 + 중앙 디렉터리 + EOCD의 정확한 바이트 수. */
export function estimateZipSize(entries: ZipEntry[]): number {
  let total = 22;
  for (const entry of entries) {
    const nameLength = Buffer.byteLength(entry.entryName.replace(/\\/g, "/"), "utf8");
    const size = entry.kind === "file" ? entry.size : entry.data.length;
    total += 30 + nameLength + size + 16 + 46 + nameLength;
  }
  return total;
}

export { crc32 };
