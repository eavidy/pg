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
    return Temporal.PlainTime.from(value);
  },
  decodeBinary: function parseBinaryTime(reader) {
    if (reader.readableLength < 8) return undefined;
    const microseconds = reader.view.getBigInt64(reader.readableStart);
    reader.readableStart += 8;
    return Temporal.PlainTime.from(formatTime(microseconds));
  },
};

export const timetz: PgColumnDataDecoder<string> = {
  decodeText: function parseTextTimeTZ(value: string): string {
    return value;
  },
  decodeBinary: function parseBinaryTimeTZ(reader) {
    if (reader.readableLength < 12) return undefined;
    const microseconds = reader.view.getBigInt64(reader.readableStart);
    reader.readableStart += 8;
    const secondsWestOfUtc = reader.view.getInt32(reader.readableStart);
    reader.readableStart += 4;
    const offset = Math.abs(secondsWestOfUtc);
    const sign = secondsWestOfUtc <= 0 ? "+" : "-";
    return `${formatTime(microseconds)}${sign}${String(Math.floor(offset / 3600)).padStart(2, "0")}:${String(
      Math.floor((offset % 3600) / 60),
    ).padStart(2, "0")}`;
  },
};

function instantFromPostgresMicroseconds(microseconds: bigint): Temporal.Instant {
  return Temporal.Instant.fromEpochNanoseconds(POSTGRES_EPOCH_INSTANT.epochNanoseconds + microseconds * 1000n);
}

function formatTime(microseconds: bigint): string {
  const hours = microseconds / 3_600_000_000n;
  const minutes = (microseconds / 60_000_000n) % 60n;
  const seconds = (microseconds / 1_000_000n) % 60n;
  const fraction = microseconds % 1_000_000n;
  const base = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
    2,
    "0",
  )}`;
  return fraction === 0n ? base : `${base}.${String(fraction).padStart(6, "0").replace(/0+$/, "")}`;
}

export const interval: PgColumnDataDecoder<string> = {
  decodeText: (value) => value,
  decodeBinary(reader) {
    if (reader.readableLength < 16) return undefined;
    const microseconds = reader.view.getBigInt64(reader.readableStart);
    const days = reader.view.getInt32(reader.readableStart + 8);
    const months = reader.view.getInt32(reader.readableStart + 12);
    reader.readableStart += 16;
    if (months === 0x7fffffff && days === 0x7fffffff && microseconds === 0x7fffffffffffffffn) return "infinity";
    if (months === -0x80000000 && days === -0x80000000 && microseconds === -0x8000000000000000n) return "-infinity";

    const parts: string[] = [];
    let previousNegative = false;
    function addUnit(value: number, unit: string) {
      if (value === 0) return;
      parts.push(`${previousNegative && value > 0 ? "+" : ""}${value} ${unit}${Math.abs(value) === 1 ? "" : "s"}`);
      previousNegative = value < 0;
    }
    addUnit(Math.trunc(months / 12), "year");
    addUnit(months % 12, "mon");
    addUnit(days, "day");
    if (microseconds !== 0n || parts.length === 0) {
      const sign = microseconds < 0n ? "-" : previousNegative && microseconds > 0n ? "+" : "";
      parts.push(sign + formatTime(microseconds < 0n ? -microseconds : microseconds));
    }
    return parts.join(" ");
  },
};
