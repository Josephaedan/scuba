// Small readers for the file formats the sources use.
import { gunzipSync, inflateRawSync } from "node:zlib";

/** CSV text as one object per row, keyed by the header. */
export function csv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") (row.push(cell), (cell = ""));
    else if (c === "\n")
      (row.push(cell), rows.push(row), (row = []), (cell = ""));
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  const [head = [], ...body] = rows;
  head[0] = head[0]?.replace(/^\uFEFF/, "");
  return body.map((r) =>
    Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])),
  );
}

/** The files of a .tar.gz. */
export function* untar(buffer) {
  const tar = gunzipSync(buffer);
  const str = (from, n) => tar.toString("utf8", from, from + n).split("\0")[0];
  for (let at = 0; at + 512 <= tar.length && tar[at];) {
    const size = parseInt(str(at + 124, 12), 8) || 0;
    if (tar[at + 156] === 48 || tar[at + 156] === 0)
      yield {
        name: [str(at + 345, 155), str(at, 100)].filter(Boolean).join("/"),
        body: tar.subarray(at + 512, at + 512 + size),
      };
    at += 512 + Math.ceil(size / 512) * 512;
  }
}

/** One file of a .zip, picked by the end of its name. */
export function unzip(zip, suffix) {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const nameLength = zip.readUInt16LE(at + 28);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    if (name.endsWith(suffix)) {
      const local = zip.readUInt32LE(at + 42);
      const start =
        local +
        30 +
        zip.readUInt16LE(local + 26) +
        zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + zip.readUInt32LE(at + 20));
      return zip.readUInt16LE(at + 10) ? inflateRawSync(data) : data;
    }
    at +=
      46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  throw new Error(`no ${suffix} in the zip`);
}

/** The rows of a .dbf table, with the named columns only. */
export function* dbf(table, names) {
  const rows = table.readUInt32LE(4);
  const head = table.readUInt16LE(8);
  const length = table.readUInt16LE(10);
  const columns = new Map();
  for (let at = 32, offset = 1; table[at] !== 0x0d; at += 32) {
    const name = table.toString("latin1", at, at + 11).split("\0")[0];
    columns.set(name, [offset, table[at + 16]]);
    offset += table[at + 16];
  }
  for (let i = 0; i < rows; i++) {
    const at = head + i * length;
    yield Object.fromEntries(
      names.map((n) => {
        const [offset, size] = columns.get(n);
        return [
          n,
          table.toString("latin1", at + offset, at + offset + size).trim(),
        ];
      }),
    );
  }
}
