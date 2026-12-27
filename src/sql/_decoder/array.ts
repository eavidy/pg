import type { PgColumnDataDecoder, PgColumnDecoder } from "@asla/pg";
import { PgProtocolError } from "@internal/error.ts";
import { ReadBuffer } from "@internal/ReadBuffer.ts";

const MAX_DIMENSIONS = 6;

/** PostgreSQL array elements use their scalar type's encoding in both formats. */
export function arrayDecoder(elementOid: number, element: PgColumnDecoder): PgColumnDecoder<unknown[]> {
  return () => {
    const decoder = typeof element === "function" ? element() : element;
    let buffer: Uint8Array | undefined;
    let offset = 0;
    return {
      decodeText: (value) => decodeTextArray(value, decoder),
      decodeBinary(reader, remainingByteLength) {
        const length = Math.min(reader.readableLength, remainingByteLength);
        const chunk = reader.buffer.subarray(reader.readableStart, reader.readableStart + length);
        reader.readableStart += length;
        if (!buffer && length === remainingByteLength) return decodeBinaryArray(chunk, elementOid, decoder);

        // A single column can span any number of receive buffers.
        buffer ??= new Uint8Array(remainingByteLength);
        buffer.set(chunk, offset);
        offset += length;
        if (length < remainingByteLength) return undefined;

        const value = buffer;
        buffer = undefined;
        offset = 0;
        return decodeBinaryArray(value, elementOid, decoder);
      },
    };
  };
}

function decodeBinaryArray(bytes: Uint8Array, elementOid: number, decoder: PgColumnDataDecoder): unknown[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 12) throw new PgProtocolError("Incomplete PostgreSQL array header");
  const dimensionCount = view.getInt32(0);
  const flags = view.getInt32(4);
  const oid = view.getUint32(8);
  let offset = 12 + dimensionCount * 8;
  if (
    dimensionCount < 0 ||
    dimensionCount > MAX_DIMENSIONS ||
    offset > bytes.byteLength ||
    (flags !== 0 && flags !== 1) ||
    oid !== elementOid
  ) {
    throw new PgProtocolError("Invalid PostgreSQL array header");
  }

  const dimensions: number[] = [];
  let count = dimensionCount === 0 ? 0 : 1;
  for (let i = 0; i < dimensionCount; i++) {
    const length = view.getInt32(12 + i * 8);
    // Lower bounds occupy the next four bytes; JavaScript arrays are zero-based.
    if (length <= 0) throw new PgProtocolError("Invalid PostgreSQL array dimension");
    dimensions.push(length);
    count *= length;
  }
  // Even a NULL element occupies four bytes. Reject impossible dimensions before allocating.
  if (count > Math.floor((bytes.byteLength - offset) / 4)) {
    throw new PgProtocolError("Invalid PostgreSQL array element count");
  }

  function readElement(): unknown {
    if (offset + 4 > bytes.byteLength) throw new PgProtocolError("Incomplete PostgreSQL array element");
    const length = view.getInt32(offset);
    offset += 4;
    if (length === -1) return null;
    if (length < 0 || offset + length > bytes.byteLength) {
      throw new PgProtocolError("Invalid PostgreSQL array element length");
    }
    // Bound each scalar decoder to its own payload, not the next element or column.
    const reader = new ReadBuffer(bytes.subarray(offset, offset + length), length);
    const value = decoder.decodeBinary(reader, length);
    if (value === undefined || reader.readableLength !== 0) {
      throw new PgProtocolError("Incomplete PostgreSQL array element decoding");
    }
    offset += length;
    return value;
  }

  function readDimension(depth: number): unknown[] {
    const result: unknown[] = [];
    for (let i = 0; i < dimensions[depth]; i++) {
      result.push(depth === dimensionCount - 1 ? readElement() : readDimension(depth + 1));
    }
    return result;
  }

  const result = dimensionCount === 0 ? [] : readDimension(0);
  if (offset !== bytes.byteLength) throw new PgProtocolError("Unexpected bytes after PostgreSQL array");
  return result;
}

function decodeTextArray(value: string, decoder: PgColumnDataDecoder): unknown[] {
  // Non-default lower bounds appear as [lower:upper]...= before the array.
  const prefix = /^(?:\[-?\d+:-?\d+\])+=/.exec(value);
  let offset = prefix?.[0].length ?? 0;

  function readElement(): unknown {
    let element = "";
    const quoted = value[offset] === '"';
    if (quoted) offset++;
    let escaped = false;
    while (offset < value.length) {
      const char = value[offset];
      if (char === "\\") {
        if (++offset >= value.length) throw new PgProtocolError("Invalid PostgreSQL array escape");
        element += value[offset++];
        escaped = true;
      } else if (quoted ? char === '"' : char === "," || char === "}") {
        if (quoted) offset++;
        return !quoted && !escaped && element.toUpperCase() === "NULL" ? null : decoder.decodeText(element);
      } else {
        element += char;
        offset++;
      }
    }
    throw new PgProtocolError("Unterminated PostgreSQL array element");
  }

  function readDimension(depth: number): unknown[] {
    if (value[offset++] !== "{" || depth > MAX_DIMENSIONS) {
      throw new PgProtocolError("Invalid PostgreSQL array dimension");
    }
    const result: unknown[] = [];
    if (value[offset] === "}") {
      offset++;
      return result;
    }
    while (true) {
      result.push(value[offset] === "{" ? readDimension(depth + 1) : readElement());
      const delimiter = value[offset++];
      if (delimiter === "}") return result;
      if (delimiter !== ",") throw new PgProtocolError("Invalid PostgreSQL array delimiter");
    }
  }

  const result = readDimension(1);
  if (offset !== value.length) throw new PgProtocolError("Unexpected characters after PostgreSQL array");
  return result;
}
