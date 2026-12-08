/**
 * Join ZIP archives in the browser. The social pack is drawn in batches (one request each, so no
 * request runs too long), and the batches are joined here into one download.
 *
 * Only reads archives written by createZip (lib/zip-archive.ts): files stored without
 * compression, sizes and checksum in each local header. The checksum is carried over, so no
 * file is read twice.
 */

export type ZipEntry = { name: Uint8Array; data: Uint8Array; crc: number };

const LOCAL = 0x04034b50;

/** The files in a stored ZIP, in order. Throws when the archive uses anything else. */
export function readStoredZip(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries: ZipEntry[] = [];
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === LOCAL) {
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    if (method !== 0 || flags & 0x0008) throw new Error("Only stored ZIP files without data descriptors can be joined.");
    const crc = view.getUint32(offset + 14, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    if (dataStart + size > bytes.length) throw new Error("ZIP file is cut short.");
    entries.push({ name: bytes.subarray(nameStart, nameStart + nameLength), data: bytes.subarray(dataStart, dataStart + size), crc });
    offset = dataStart + size;
  }
  return entries;
}

function dosStamp(date: Date): { time: number; date: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** One stored ZIP from the given files. A later file with the same name as an earlier one is dropped. */
export function writeStoredZip(entries: ZipEntry[], now = new Date()): Uint8Array {
  const seen = new Set<string>();
  const decoder = new TextDecoder();
  const files = entries.filter((entry) => {
    const key = decoder.decode(entry.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const stamp = dosStamp(now);
  const localSize = files.reduce((sum, file) => sum + 30 + file.name.length + file.data.length, 0);
  const centralSize = files.reduce((sum, file) => sum + 46 + file.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  let offset = 0;
  const offsets: number[] = [];
  for (const file of files) {
    offsets.push(offset);
    view.setUint32(offset, LOCAL, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 0x0800, true);
    view.setUint16(offset + 8, 0, true);
    view.setUint16(offset + 10, stamp.time, true);
    view.setUint16(offset + 12, stamp.date, true);
    view.setUint32(offset + 14, file.crc, true);
    view.setUint32(offset + 18, file.data.length, true);
    view.setUint32(offset + 22, file.data.length, true);
    view.setUint16(offset + 26, file.name.length, true);
    view.setUint16(offset + 28, 0, true);
    out.set(file.name, offset + 30);
    out.set(file.data, offset + 30 + file.name.length);
    offset += 30 + file.name.length + file.data.length;
  }
  const centralStart = offset;
  files.forEach((file, index) => {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, stamp.time, true);
    view.setUint16(offset + 14, stamp.date, true);
    view.setUint32(offset + 16, file.crc, true);
    view.setUint32(offset + 20, file.data.length, true);
    view.setUint32(offset + 24, file.data.length, true);
    view.setUint16(offset + 28, file.name.length, true);
    // Bytes 30-41 (extra, comment, disk, attributes) stay zero.
    view.setUint32(offset + 42, offsets[index], true);
    out.set(file.name, offset + 46);
    offset += 46 + file.name.length;
  });
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 8, files.length, true);
  view.setUint16(offset + 10, files.length, true);
  view.setUint32(offset + 12, offset - centralStart, true);
  view.setUint32(offset + 16, centralStart, true);
  return out;
}

/** Join several stored ZIPs into one. */
export function joinStoredZips(archives: Uint8Array[]): Uint8Array {
  return writeStoredZip(archives.flatMap((archive) => readStoredZip(archive)));
}
