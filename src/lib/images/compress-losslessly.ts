const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_DECODED_PNG_BYTES = 128 * 1024 * 1024;
const MAX_COMPRESSIBLE_PNG_FILE_BYTES = 50 * 1024 * 1024;
const PNG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < table.length; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

type PngChunk = { type: string; bytes: Uint8Array<ArrayBuffer> };

async function readStreamWithLimit(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel("Image stream exceeded safe limit");
        throw new Error("Image stream exceeded safe limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function createPngChunk(type: string, data: Uint8Array) {
  const chunk = new Uint8Array(data.byteLength + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.byteLength, false);
  const typeBytes = new TextEncoder().encode(type);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);

  let crc = 0xffffffff;
  for (const byte of typeBytes) crc = PNG_CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  for (const byte of data) crc = PNG_CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  view.setUint32(data.byteLength + 8, (crc ^ 0xffffffff) >>> 0, false);
  return chunk;
}

function getExpectedPngDataLength(width: number, height: number, bitDepth: number, colorType: number) {
  const channelsByColorType: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const channels = channelsByColorType[colorType];
  if (!channels || width <= 0 || height <= 0) return null;

  const bytesPerRow = Math.ceil((width * channels * bitDepth) / 8);
  const decodedLength = (bytesPerRow + 1) * height;
  return Number.isSafeInteger(decodedLength) && decodedLength <= MAX_DECODED_PNG_BYTES ? decodedLength : null;
}

async function recompressPngLosslessly(file: File): Promise<File> {
  if (file.size > MAX_COMPRESSIBLE_PNG_FILE_BYTES || typeof CompressionStream === "undefined" || typeof DecompressionStream === "undefined") return file;

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 33 || !PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return file;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: PngChunk[] = [];
  const imageDataParts: Uint8Array[] = [];
  let imageDataLength = 0;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = -1;
  let imageDataIndex = -1;
  let sawImageData = false;
  let imageDataEnded = false;
  let sawEnd = false;
  let offset = PNG_SIGNATURE.byteLength;

  while (offset + 12 <= bytes.length) {
    const dataLength = view.getUint32(offset, false);
    const chunkEnd = offset + dataLength + 12;
    if (chunkEnd > bytes.length) return file;

    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const chunkBytes = bytes.subarray(offset, chunkEnd);

    if (chunks.length === 0 && type !== "IHDR") return file;
    if (type === "IHDR") {
      if (dataLength !== 13 || width !== 0) return file;
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      interlace = bytes[dataStart + 12];
    }

    if (type === "IDAT") {
      if (imageDataEnded) return file;
      if (!sawImageData) imageDataIndex = chunks.length;
      sawImageData = true;
      imageDataLength += dataLength;
      if (imageDataLength > MAX_DECODED_PNG_BYTES) return file;
      imageDataParts.push(bytes.subarray(dataStart, dataStart + dataLength));
    } else {
      if (sawImageData) imageDataEnded = true;
      chunks.push({ type, bytes: chunkBytes });
    }

    offset = chunkEnd;
    if (type === "IEND") {
      sawEnd = true;
      break;
    }
  }

  if (!sawImageData || !sawEnd || offset !== bytes.length || interlace !== 0) return file;
  const expectedLength = getExpectedPngDataLength(width, height, bitDepth, colorType);
  if (!expectedLength) return file;

  try {
    const encodedData = new Uint8Array(imageDataLength);
    let encodedOffset = 0;
    for (const part of imageDataParts) {
      encodedData.set(part, encodedOffset);
      encodedOffset += part.byteLength;
    }

    const decodedData = await readStreamWithLimit(
      new Blob([encodedData]).stream().pipeThrough(new DecompressionStream("deflate")),
      MAX_DECODED_PNG_BYTES,
    );
    if (decodedData.byteLength !== expectedLength) return file;

    const compressedData = await readStreamWithLimit(
      new Blob([decodedData]).stream().pipeThrough(new CompressionStream("deflate")),
      MAX_DECODED_PNG_BYTES,
    );
    if (compressedData.byteLength >= imageDataLength) return file;

    const replacementImageData = createPngChunk("IDAT", compressedData);
    const outputParts: BlobPart[] = [bytes.subarray(0, PNG_SIGNATURE.byteLength)];
    for (let index = 0; index <= chunks.length; index += 1) {
      if (index === imageDataIndex) outputParts.push(replacementImageData);
      if (index < chunks.length) outputParts.push(chunks[index].bytes);
    }

    if (imageDataIndex < 0) return file;
    const optimized = new File(outputParts, file.name, { type: file.type, lastModified: file.lastModified });
    return optimized.size < file.size ? optimized : file;
  } catch {
    return file;
  }
}

/** Recompress PNG data only when the decoded image bytes stay identical and the file gets smaller. */
export async function compressImageLosslessly(file: File): Promise<File> {
  if (file.type !== "image/png") return file;
  return recompressPngLosslessly(file);
}
