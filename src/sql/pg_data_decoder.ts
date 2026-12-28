import { arrayDecoder } from "./_decoder/array.ts";
import { json, jsonb } from "./_decoder/json.ts";
import { inet, macaddr } from "./_decoder/network.ts";
import { int64, boolean, float32, float64, numeric, int32, uInt64, uInt32 } from "./_decoder/numeric.ts";
import { date, interval, time, timestamp, timestamptz, timetz } from "./_decoder/datetime.ts";
import { bitText, bytea, char, text, uuid } from "./_decoder/text.ts";
import type { PgColumnDataDecoder, PgColumnDecoder, PgDataTypeDecoderMap } from "@asla/pg";
import { PgOid } from "@asla/pg";

const voidDecoder: PgColumnDataDecoder<undefined> = {
  decodeText: (value: string) => undefined,
  decodeBinary: () => undefined,
};

/**
 * 默认列解码器映射；函数条目需为每列调用一次，以隔离分段解码状态。
 * 内置数组类型返回普通或嵌套的 JavaScript 数组，元素沿用对应标量解码规则，不保留 PostgreSQL 下标起点。
 * date、timestamp 和 timestamptz 的无穷值返回数字 Infinity 或 -Infinity，有限值返回对应的 Temporal 对象。
 * date、timestamp 和 timestamptz 的文本解码仅支持 PostgreSQL `DateStyle` 的 `ISO` 输出样式；二进制解码不受此设置影响。
 * @public
 * @since 0.3.0
 */
export const PG_DATA_DECODER_V1: PgDataTypeDecoderMap = createDataDecoderV1();

/** @__NO_SIDE_EFFECTS__ */
function createDataDecoderV1(): PgDataTypeDecoderMap {
  const map = new Map<number, PgColumnDecoder<unknown>>();
  map.set(PgOid.BOOL, boolean);
  map.set(PgOid.BYTEA, bytea);
  map.set(PgOid.CHAR, char);
  map.set(PgOid.NAME, text);
  map.set(PgOid.INT8, int64);
  map.set(PgOid.INT2, int32);
  map.set(PgOid.INT4, int32);
  map.set(PgOid.TEXT, text);
  map.set(PgOid.OID, uInt32);
  map.set(PgOid.XID, uInt32);
  map.set(PgOid.XID8, uInt64);
  map.set(PgOid.FLOAT4, float32);
  map.set(PgOid.FLOAT8, float64);
  map.set(PgOid.DATE, date);
  map.set(PgOid.TIME, time);
  map.set(PgOid.TIMESTAMP, timestamp);
  map.set(PgOid.TIMESTAMPTZ, timestamptz);
  map.set(PgOid.TIMETZ, timetz);
  map.set(PgOid.INTERVAL, interval);
  map.set(PgOid.NUMERIC, numeric);
  map.set(PgOid.BPCHAR, text);
  map.set(PgOid.VARCHAR, text);
  map.set(PgOid.XML, text);
  map.set(PgOid.JSON, json);
  map.set(PgOid.JSONB, jsonb);
  map.set(PgOid.UUID, uuid);
  map.set(PgOid.BIT, bitText);
  map.set(PgOid.VARBIT, bitText);
  map.set(PgOid.REGCLASS, {
    ...uInt32,
    // The text representation may be a relation name instead of an OID.
    decodeText: (value) => (/^\d+$/.test(value) ? Number(value) : value),
  });
  map.set(PgOid.INET, inet);
  map.set(PgOid.MACADDR, macaddr);
  map.set(PgOid.MACADDR8, macaddr);
  map.set(PgOid.VOID, voidDecoder);
  map.set(PgOid.UNKNOWN, text);
  const arrayTypes = [
    [PgOid.BOOL_ARRAY, PgOid.BOOL],
    [PgOid.BYTEA_ARRAY, PgOid.BYTEA],
    [PgOid.CHAR_ARRAY, PgOid.CHAR],
    [PgOid.NAME_ARRAY, PgOid.NAME],
    [PgOid.INT8_ARRAY, PgOid.INT8],
    [PgOid.INT2_ARRAY, PgOid.INT2],
    [PgOid.INT4_ARRAY, PgOid.INT4],
    [PgOid.TEXT_ARRAY, PgOid.TEXT],
    [PgOid.OID_ARRAY, PgOid.OID],
    [PgOid.XID_ARRAY, PgOid.XID],
    [PgOid.XID8_ARRAY, PgOid.XID8],
    [PgOid.FLOAT4_ARRAY, PgOid.FLOAT4],
    [PgOid.FLOAT8_ARRAY, PgOid.FLOAT8],
    [PgOid.DATE_ARRAY, PgOid.DATE],
    [PgOid.TIME_ARRAY, PgOid.TIME],
    [PgOid.TIMESTAMP_ARRAY, PgOid.TIMESTAMP],
    [PgOid.TIMESTAMPTZ_ARRAY, PgOid.TIMESTAMPTZ],
    [PgOid.TIMETZ_ARRAY, PgOid.TIMETZ],
    [PgOid.INTERVAL_ARRAY, PgOid.INTERVAL],
    [PgOid.NUMERIC_ARRAY, PgOid.NUMERIC],
    [PgOid.BPCHAR_ARRAY, PgOid.BPCHAR],
    [PgOid.VARCHAR_ARRAY, PgOid.VARCHAR],
    [PgOid.XML_ARRAY, PgOid.XML],
    [PgOid.JSON_ARRAY, PgOid.JSON],
    [PgOid.JSONB_ARRAY, PgOid.JSONB],
    [PgOid.UUID_ARRAY, PgOid.UUID],
    [PgOid.BIT_ARRAY, PgOid.BIT],
    [PgOid.VARBIT_ARRAY, PgOid.VARBIT],
    [PgOid.REGCLASS_ARRAY, PgOid.REGCLASS],
    [PgOid.INET_ARRAY, PgOid.INET],
    [PgOid.MACADDR_ARRAY, PgOid.MACADDR],
    [PgOid.MACADDR8_ARRAY, PgOid.MACADDR8],
  ];
  for (const [arrayOid, elementOid] of arrayTypes) {
    map.set(arrayOid, arrayDecoder(elementOid, map.get(elementOid)!));
  }
  return map;
}
