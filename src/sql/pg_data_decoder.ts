import { arrayDecoder } from "./_decoder/array.ts";
import { json, jsonb } from "./_decoder/json.ts";
import { inet, macaddr } from "./_decoder/network.ts";
import { int64, boolean, float32, float64, numeric, int32, uInt64, uInt32 } from "./_decoder/numeric.ts";
import { date, interval, time, timestamp, timestamptz, timetz } from "./_decoder/datetime.ts";
import { bitText, bytea, char, text, uuid } from "./_decoder/text.ts";
import type { PgColumnDataDecoder, PgColumnDecoder, PgDataTypeDecoderGetter } from "@asla/pg";
import { PgOID } from "@asla/pg";

const voidDecoder: PgColumnDataDecoder<undefined> = {
  decodeText: (value: string) => undefined,
  decodeBinary: () => undefined,
};

/**
 * 按 PostgreSQL 类型 OID 注册列解码器或工厂。可传入条目迭代器以复制已有映射。
 * @public
 * @since 0.3.2
 */
export class PgDataTypeDecoderMap implements PgDataTypeDecoderGetter {
  #decoders: Map<number, PgColumnDecoder>;

  constructor(entries?: Iterable<readonly [number, PgColumnDecoder]>) {
    this.#decoders = new Map(entries);
  }

  /** 已注册的 OID 数量。 */
  get size(): number {
    return this.#decoders.size;
  }

  /** 查找解码器或工厂；未注册时返回 undefined。 */
  get(key: number): PgColumnDecoder | undefined {
    return this.#decoders.get(key);
  }

  /** 判断指定 OID 是否已注册。 */
  has(key: number): boolean {
    return this.#decoders.has(key);
  }

  /** 注册或替换指定 OID 的解码器或工厂，并返回当前实例。 */
  set(key: number, decoder: PgColumnDecoder): this {
    this.#decoders.set(key, decoder);
    return this;
  }

  /** 按注册顺序遍历 OID 和对应的解码器或工厂。 */
  [Symbol.iterator](): IterableIterator<[number, PgColumnDecoder]> {
    return this.#decoders[Symbol.iterator]();
  }

  /** 按内置数组类型 OID 查找已注册的元素解码器或工厂；找不到时返回 undefined。 */
  getArrayElementType(key: number): PgColumnDecoder | undefined {
    const elementOid = PG_OID_ARRAY_MAP.get(key);
    return elementOid === undefined ? undefined : this.get(elementOid);
  }
}

/** @__NO_SIDE_EFFECTS__ */
function createDataDecoderV1(): PgDataTypeDecoderMap {
  const map = new PgDataTypeDecoderMap();
  map.set(PgOID.BOOL, boolean);
  map.set(PgOID.BYTEA, bytea);
  map.set(PgOID.CHAR, char);
  map.set(PgOID.NAME, text);
  map.set(PgOID.INT8, int64);
  map.set(PgOID.INT2, int32);
  map.set(PgOID.INT4, int32);
  map.set(PgOID.TEXT, text);
  map.set(PgOID.OID, uInt32);
  map.set(PgOID.XID, uInt32);
  map.set(PgOID.XID8, uInt64);
  map.set(PgOID.FLOAT4, float32);
  map.set(PgOID.FLOAT8, float64);
  map.set(PgOID.DATE, date);
  map.set(PgOID.TIME, time);
  map.set(PgOID.TIMESTAMP, timestamp);
  map.set(PgOID.TIMESTAMPTZ, timestamptz);
  map.set(PgOID.TIMETZ, timetz);
  map.set(PgOID.INTERVAL, interval);
  map.set(PgOID.NUMERIC, numeric);
  map.set(PgOID.BPCHAR, text);
  map.set(PgOID.VARCHAR, text);
  map.set(PgOID.XML, text);
  map.set(PgOID.JSON, json);
  map.set(PgOID.JSONB, jsonb);
  map.set(PgOID.UUID, uuid);
  map.set(PgOID.BIT, bitText);
  map.set(PgOID.VARBIT, bitText);
  map.set(PgOID.REGCLASS, {
    ...uInt32,
    // The text representation may be a relation name instead of an OID.
    decodeText: (value) => (/^\d+$/.test(value) ? Number(value) : value),
  });
  map.set(PgOID.INET, inet);
  map.set(PgOID.MACADDR, macaddr);
  map.set(PgOID.MACADDR8, macaddr);
  map.set(PgOID.VOID, voidDecoder);
  map.set(PgOID.UNKNOWN, text);

  for (const [arrayOid, elementOid] of PG_OID_ARRAY_MAP) {
    map.set(arrayOid, arrayDecoder(elementOid, map.get(elementOid)!));
  }
  return map;
}

const PG_OID_ARRAY_MAP = new Map<number, number>([
  [PgOID.ARRAY_BOOL, PgOID.BOOL],
  [PgOID.ARRAY_BYTEA, PgOID.BYTEA],
  [PgOID.ARRAY_CHAR, PgOID.CHAR],
  [PgOID.ARRAY_NAME, PgOID.NAME],
  [PgOID.ARRAY_INT8, PgOID.INT8],
  [PgOID.ARRAY_INT2, PgOID.INT2],
  [PgOID.ARRAY_INT4, PgOID.INT4],
  [PgOID.ARRAY_TEXT, PgOID.TEXT],
  [PgOID.ARRAY_OID, PgOID.OID],
  [PgOID.ARRAY_XID, PgOID.XID],
  [PgOID.ARRAY_XID8, PgOID.XID8],
  [PgOID.ARRAY_FLOAT4, PgOID.FLOAT4],
  [PgOID.ARRAY_FLOAT8, PgOID.FLOAT8],
  [PgOID.ARRAY_DATE, PgOID.DATE],
  [PgOID.ARRAY_TIME, PgOID.TIME],
  [PgOID.ARRAY_TIMESTAMP, PgOID.TIMESTAMP],
  [PgOID.ARRAY_TIMESTAMPTZ, PgOID.TIMESTAMPTZ],
  [PgOID.ARRAY_TIMETZ, PgOID.TIMETZ],
  [PgOID.ARRAY_INTERVAL, PgOID.INTERVAL],
  [PgOID.ARRAY_NUMERIC, PgOID.NUMERIC],
  [PgOID.ARRAY_BPCHAR, PgOID.BPCHAR],
  [PgOID.ARRAY_VARCHAR, PgOID.VARCHAR],
  [PgOID.ARRAY_XML, PgOID.XML],
  [PgOID.ARRAY_JSON, PgOID.JSON],
  [PgOID.ARRAY_JSONB, PgOID.JSONB],
  [PgOID.ARRAY_UUID, PgOID.UUID],
  [PgOID.ARRAY_BIT, PgOID.BIT],
  [PgOID.ARRAY_VARBIT, PgOID.VARBIT],
  [PgOID.ARRAY_REGCLASS, PgOID.REGCLASS],
  [PgOID.ARRAY_INET, PgOID.INET],
  [PgOID.ARRAY_MACADDR, PgOID.MACADDR],
  [PgOID.ARRAY_MACADDR8, PgOID.MACADDR8],
]);

/**
 * 默认列解码器映射；函数条目需为每列调用一次，以隔离分段解码状态。
 * 内置数组类型返回普通或嵌套的 JavaScript 数组，元素沿用对应标量解码规则，不保留 PostgreSQL 下标起点。
 * date、timestamp 和 timestamptz 的无穷值返回数字 Infinity 或 -Infinity，有限值返回对应的 Temporal 对象。
 * date、timestamp 和 timestamptz 的文本解码仅支持 PostgreSQL `DateStyle` 的 `ISO` 输出样式；二进制解码不受此设置影响。
 * @public
 * @since 0.3.0
 */
export const PG_DATA_DECODER_V1: PgDataTypeDecoderMap = createDataDecoderV1();
