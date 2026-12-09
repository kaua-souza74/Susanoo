import assert from "node:assert/strict";
import { CHAT_ATTACHMENT_MAX_BYTES, validateChatAttachment, validateChatAttachmentBatch } from "../src/lib/chat/attachment-validation.mjs";

const signatures = {
  jpeg: [0xff, 0xd8, 0xff, 0x00],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  webp: [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50],
};
function file(name, type, bytes = signatures.jpeg, size = bytes.length) {
  const blob = new File([Uint8Array.from(bytes)], name, { type });
  Object.defineProperty(blob, "size", { value: size });
  return blob;
}

assert.equal(await validateChatAttachment(file("ok.jpg", "image/jpeg", signatures.jpeg, CHAT_ATTACHMENT_MAX_BYTES)), null, "JPEG at 5 MiB is allowed");
assert.match(await validateChatAttachment(file("large.jpg", "image/jpeg", signatures.jpeg, CHAT_ATTACHMENT_MAX_BYTES + 1)), /5 MB/);
assert.equal(await validateChatAttachment(file("ok.png", "image/png", signatures.png)), null, "PNG is allowed");
assert.equal(await validateChatAttachment(file("ok.webp", "image/webp", signatures.webp)), null, "WebP is allowed");
assert.notEqual(await validateChatAttachment(file("bad.svg", "image/svg+xml", [0x3c, 0x73, 0x76, 0x67])), null, "SVG is blocked");
assert.notEqual(await validateChatAttachment(file("fake.jpg", "image/jpeg", [0x3c, 0x68, 0x74, 0x6d])), null, "HTML renamed to JPEG is blocked");
assert.notEqual(await validateChatAttachment(file("fake.jpg", "image/jpeg", [0x00, 0x01, 0x02])), null, "fake JPEG signature is blocked");
assert.notEqual(await validateChatAttachment(file("vector.svg", "image/svg+xml", [0x3c, 0x73, 0x76, 0x67])), null, "SVG is blocked");
assert.notEqual(await validateChatAttachment(file("page.html", "text/html", [0x3c, 0x68, 0x74, 0x6d])), null, "HTML is blocked");
assert.notEqual(await validateChatAttachment(file("archive.zip", "application/zip", [0x50, 0x4b, 0x03, 0x04])), null, "ZIP is blocked");
assert.notEqual(await validateChatAttachment(file("partial.crdownload", "application/octet-stream", [0x50, 0x4b, 0x03, 0x04])), null, "crdownload is blocked");
assert.equal((await validateChatAttachmentBatch(Array.from({ length: 4 }, () => file("ok.jpg", "image/jpeg")))).valid, true, "4 files allowed");
assert.equal((await validateChatAttachmentBatch(Array.from({ length: 5 }, () => file("ok.jpg", "image/jpeg")))).valid, false, "5 files blocked");
console.log("chat attachment validation: 13 checks passed");
