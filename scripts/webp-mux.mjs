// Pure-Node zero-dependency animated WebP muxer (supports 8-bit alpha from Chrome canvas.toBlob("image/webp")).
// Follows the WebP Container Specification: RIFF + WEBP + VP8X + ANIM + ANMF chunks.

/** Extracts the raw VP8/VP8L (+ optional ALPH) sub-chunks from a single-frame WebP Buffer. */
function parseWebpFrame(buf) {
  if (
    buf.length < 12 ||
    buf.toString("ascii", 0, 4) !== "RIFF" ||
    buf.toString("ascii", 8, 12) !== "WEBP"
  ) {
    throw new Error("Invalid WebP frame buffer");
  }
  const chunks = [];
  let offset = 12;
  let hasAlpha = false;
  let width = 0;
  let height = 0;

  while (offset + 8 <= buf.length) {
    const fourcc = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > buf.length) break;
    const payload = buf.subarray(start, end);

    if (fourcc === "VP8X" && payload.length >= 10) {
      hasAlpha = (payload[0] & 0x10) !== 0;
      width = 1 + payload.readUIntLE(4, 3);
      height = 1 + payload.readUIntLE(7, 3);
    } else if (fourcc === "ALPH") {
      hasAlpha = true;
      chunks.push({ fourcc, payload });
    } else if (fourcc === "VP8 " || fourcc === "VP8L") {
      if (fourcc === "VP8L" && payload.length >= 5 && payload[0] === 0x2f) {
        const bits = payload.readUInt32LE(1);
        width = width || (bits & 0x3fff) + 1;
        height = height || ((bits >> 14) & 0x3fff) + 1;
        if ((bits >> 28) & 1) hasAlpha = true;
      } else if (fourcc === "VP8 " && payload.length >= 10) {
        width = width || payload.readUInt16LE(6) & 0x3fff;
        height = height || payload.readUInt16LE(8) & 0x3fff;
      }
      chunks.push({ fourcc, payload });
    }

    offset = end + (size & 1);
  }
  if (!chunks.length) {
    throw new Error("WebP frame contained no VP8/VP8L chunk");
  }
  return { chunks, hasAlpha, width, height };
}

function makeChunk(fourcc, payload) {
  const pad = payload.length & 1;
  const out = Buffer.alloc(8 + payload.length + pad);
  out.write(fourcc, 0, 4, "ascii");
  out.writeUInt32LE(payload.length, 4);
  payload.copy(out, 8);
  return out;
}

/**
 * Joins an array of single-frame WebP Buffers into one looping animated WebP Buffer with alpha.
 * @param {Buffer[]} frameBuffers
 * @param {number} frameDurationMs
 * @returns {Buffer}
 */
export function muxAnimatedWebp(frameBuffers, frameDurationMs) {
  if (!frameBuffers.length) throw new Error("No frames to mux");
  const parsed = frameBuffers.map(parseWebpFrame);
  const width = parsed[0].width;
  const height = parsed[0].height;
  const hasAlpha = parsed.some((p) => p.hasAlpha);
  const dur = Math.max(10, Math.round(frameDurationMs));

  // VP8X: flags (animation 0x02 | alpha 0x10), reserved, width-1 (24-bit LE), height-1 (24-bit LE)
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x02 | (hasAlpha ? 0x10 : 0);
  vp8x.writeUIntLE(width - 1, 4, 3);
  vp8x.writeUIntLE(height - 1, 7, 3);

  // ANIM: background RGBA (transparent: 0,0,0,0), loop count (0 = infinite)
  const anim = Buffer.alloc(6);
  anim.writeUInt32LE(0x00000000, 0);
  anim.writeUInt16LE(0, 4);

  const anmfs = parsed.map((f) => {
    const sub = Buffer.concat(
      f.chunks.map((c) => makeChunk(c.fourcc, c.payload)),
    );
    const header = Buffer.alloc(16);
    // x/2 = 0, y/2 = 0, width-1, height-1, duration, flags (bit 0 = dispose to bg, bit 1 = do not blend)
    header.writeUIntLE(width - 1, 6, 3);
    header.writeUIntLE(height - 1, 9, 3);
    header.writeUIntLE(dur, 12, 3);
    header[15] = 0x03; // dispose=1 (clear to transparent), blend=1 (replace, no alpha accumulation)
    return makeChunk("ANMF", Buffer.concat([header, sub]));
  });

  const body = Buffer.concat([
    Buffer.from("WEBP", "ascii"),
    makeChunk("VP8X", vp8x),
    makeChunk("ANIM", anim),
    ...anmfs,
  ]);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0, 4, "ascii");
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}
