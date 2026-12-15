// The pack a keep writes its texts with (CONCEPTION 4.2; Part 1, I.3.5, The commit): one call of `git
// unpack-objects` writes any number of blobs from it, where `hash-object -w` writes one per call, so the calls of git a
// keep makes do not grow with the number of texts it writes.

import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';

/**
 * A pack of version 2 that holds these blobs, as `git unpack-objects` reads it on its standard input: the header, each
 * object as its type and size then its bytes deflated, and the digest of all that in the object format of the
 * repository. `unpack-objects` writes each blob as `hash-object -w --no-filters` would: a loose object named by the
 * digest of its bytes.
 * @param {Buffer[]} blobs @param {string} [format] @returns {Buffer}
 */
export function packOfBlobs(blobs, format = 'sha1') {
  const head = Buffer.alloc(12);
  head.write('PACK', 0, 'latin1');
  head.writeUInt32BE(2, 4);
  head.writeUInt32BE(blobs.length, 8);
  const parts = [head];
  for (const b of blobs) {
    // The first byte holds the type (3, a blob) and the low four bits of the size, each next byte seven more bits;
    // the high bit says that a byte follows.
    let size = Math.floor(b.length / 16);
    const sizeBytes = [0x30 | (b.length % 16)];
    while (size > 0) {
      sizeBytes[sizeBytes.length - 1] |= 0x80;
      sizeBytes.push(size % 128);
      size = Math.floor(size / 128);
    }
    parts.push(Buffer.from(sizeBytes), deflateSync(b));
  }
  const body = Buffer.concat(parts);
  return Buffer.concat([body, createHash(format === 'sha256' ? 'sha256' : 'sha1').update(body).digest()]);
}
