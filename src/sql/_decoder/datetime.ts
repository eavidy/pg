import type { PgColumnDataDecoder } from "@asla/pg";

const POSTGRES_EPOCH_DATE = Temporal.PlainDate.from("2000-01-01");
const POSTGRES_EPOCH_INSTANT = Temporal.Instant.from("2000-01-01T00:00:00Z");

export const date: PgColumnDataDecoder<Temporal.PlainDate | number> = {
  decodeText: function parseTextDate(value: string): Temporal.PlainDate | number {
    if (value === "infinity") return Infinity;
    if (value === "-infinity") return -Infinity;
    return Temporal.PlainDate.from(value);
  },
  decodeBinary: function parseBinaryDate(reader) {
    if (reader.readableLength < 4) return undefined;
    const days = reader.view.getInt32(reader.readableStart);
    reader.readableStart += 4;
    if (days === 0x7fffffff) return Infinity;
    if (days === -0x80000000) return -Infinity;
    return POSTGRES_EPOCH_DATE.add({ days });
  },
};

export const timestamp: PgColumnDataDecoder<Temporal.PlainDateTime | number> = {
  decodeText: function parseTextTimestamp(value: string): Temporal.PlainDateTime | number {
    if (value === "infinity") return Infinity;
    if (value === "-infinity") return -Infinity;
    return Temporal.PlainDateTime.from(value.replace(" ", "T"));
  },
  decodeBinary: function parseBinaryTimestamp(reader) {
    if (reader.readableLength < 8) return undefined;
    const microseconds = reader.view.getBigInt64(reader.readableStart);
    reader.readableStart += 8;
    if (microseconds === 0x7fffffffffffffffn) return Infinity;
    if (microseconds === -0x8000000000000000n) return -Infinity;
    return instantFromPostgresMicroseconds(microseconds).toZonedDateTimeISO("UTC").toPlainDateTime();
  },
};

export const timestamptz: PgColumnDataDecoder<Temporal.Instant | number> = {
  decodeText: function parseTextTimestampTZ(value: string): Temporal.Instant | number {
    if (value === "infinity") return Infinity;
    if (value === "-infinity") return -Infinity;
    return Temporal.Instant.from(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  },
  decodeBinary: function parseBinaryTimestampTZ(reader) {
    if (reader.readableLength < 8) return undefined;
    const microseconds = reader.view.getBigInt64(reader.readableStart);
    reader.readableStart += 8;
    if (microseconds === 0x7fffffffffffffffn) return Infinity;
    if (microseconds === -0x8000000000000000n) return -Infinity;
    return instantFromPostgresMicroseconds(microseconds);
  },
};

export const time: PgColumnDataDecoder<Temporal.PlainTime> = {
  decodeText: function parseTextTime(value: string): Temporal.PlainTime {
    // HH:mm:ss[.ffffff] format for time values
    return Temporal.PlainTime.from(value);
  },
  decodeBinary: function parseBinaryTime(reader) {
    if (reader.readableLength < 8) return undefined;
    const microseconds = reader.view.getBigInt64(reader.readableStart);
    reader.readableStart += 8;
    return microsecondsToPlainTime(microseconds);
  },
};

//TODO: 支持 TIMETZ 类型的解码。目前没能很好地在 JS 处理时区
export const timetz: PgColumnDataDecoder<undefined> = {
  decodeText: function parseTextTimeTZ(value: string) {
    return undefined;
  },
  decodeBinary: function parseBinaryTimeTZ(reader) {
    if (reader.readableLength < 12) return undefined;
    reader.readableStart += 12;
    return undefined;
  },
};

function instantFromPostgresMicroseconds(microseconds: bigint): Temporal.Instant {
  return Temporal.Instant.fromEpochNanoseconds(POSTGRES_EPOCH_INSTANT.epochNanoseconds + microseconds * 1000n);
}

function microsecondsToPlainTime(microseconds: bigint): Temporal.PlainTime {
  const hours = microseconds / 3_600_000_000n;
  const minutes = (microseconds / 60_000_000n) % 60n;
  const seconds = (microseconds / 1_000_000n) % 60n;
  const fraction = microseconds % 1_000_000n;
  return Temporal.PlainTime.from(
    {
      hour: Number(hours),
      minute: Number(minutes),
      second: Number(seconds),
      millisecond: Number(fraction / 1000n),
      microsecond: Number(fraction % 1000n),
    },
    { overflow: "reject" },
  );
}

//TODO: 支持 INTERVAL 类型的解码。目前没能很好地在 JS 处理 INTERVAL
export const interval: PgColumnDataDecoder<undefined> = {
  decodeText: function parseTextTimeTZ(value: string) {
    return undefined;
  },
  decodeBinary: function parseBinaryTimeTZ(reader) {
    if (reader.readableLength < 16) return undefined;
    reader.readableStart += 16;
    return undefined;
  },
};
