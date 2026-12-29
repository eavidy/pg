import { arrayDecoder } from "./_decoder/array.ts";
import { json, jsonb } from "./_decoder/json.ts";
import { inet, macaddr } from "./_decoder/network.ts";
import { int64, boolean, float32, float64, numeric, int32, uInt64, uInt32 } from "./_decoder/numeric.ts";
import { date, time, timestamp, timestamptz } from "./_decoder/datetime.ts";
import { bitText, bytea, char, text, uuid } from "./_decoder/text.ts";
import type {
  FieldInfo,
  PgArrayDecodeContext,
  PgColumnDataDecoder,
  PgColumnDecoder,
  PgDataTypeDecoderGetter,
} from "@asla/pg";
import { PgTypeId, PgTypeMap, getPgDataDecoder, NoDecoderError } from "@asla/pg";
const DEFAULT_PG_TYPE_MAP = new PgTypeMap();

const voidDecoder: PgColumnDataDecoder<undefined> = {
  decodeText: (value: string) => undefined,
  decodeBinary: () => undefined,
};

/**
 * 按 PostgreSQL 逻辑类型标识 TypeId 注册列解码器或工厂。可传入条目迭代器以复制已有映射。
 * @public
 * @since 0.3.2
 */
export class PgDataTypeDecoderMap implements PgDataTypeDecoderGetter {
  #decoders: Map<PgTypeId, PgColumnDecoder>;

  constructor(entries?: Iterable<readonly [PgTypeId, PgColumnDecoder]>) {
    this.#decoders = new Map(entries);
  }

  /** 已注册的标量类型数量。 */
  get size(): number {
    return this.#decoders.size;
  }

  /** 查找解码器或工厂；未注册时返回 undefined。 */
  get(key: PgTypeId, array?: PgArrayDecodeContext): PgColumnDecoder | undefined {
    const context = array ?? DEFAULT_PG_TYPE_MAP.getArrayContext(key);
    if (!context) return this.#decoders.get(key);
    const element = this.#decoders.get(context.elementTypeId);
    if (!element) return undefined;
    return () => arrayDecoder(context, typeof element === "function" ? element() : element);
  }

  /** 判断指定 TypeId 是否已注册。 */
  has(key: PgTypeId): boolean {
    return this.get(key) !== undefined;
  }

  /** 注册或替换指定标量 TypeId 的解码器或工厂，并返回当前实例。真实数组自动派生，不需要单独注册。 */
  set(key: PgTypeId, decoder: PgColumnDecoder): this {
    this.#decoders.set(key, decoder);
    return this;
  }

  /** 按注册顺序遍历 TypeId 和对应的解码器或工厂。 */
  [Symbol.iterator](): IterableIterator<[PgTypeId, PgColumnDecoder]> {
    return this.#decoders[Symbol.iterator]();
  }

  /** 按数组 TypeId 和类型映射查找元素解码器或工厂；未指定映射时使用内置类型。 */
  getArrayElementType(key: PgTypeId, typeMap: PgTypeMap = DEFAULT_PG_TYPE_MAP): PgColumnDecoder | undefined {
    const elementType = typeMap.getByTypeId(key)?.elementTypeId;
    return elementType === undefined ? undefined : this.#decoders.get(elementType);
  }
}

/** @__NO_SIDE_EFFECTS__ */
function createDataDecoderV1(): PgDataTypeDecoderMap {
  const map = new PgDataTypeDecoderMap();
  map.set(PgTypeId.BOOL, boolean);
  map.set(PgTypeId.BYTEA, bytea);
  map.set(PgTypeId.CHAR, char);
  map.set(PgTypeId.NAME, text);
  map.set(PgTypeId.INT8, int64);
  map.set(PgTypeId.INT2, int32);
  map.set(PgTypeId.INT4, int32);
  map.set(PgTypeId.TEXT, text);
  map.set(PgTypeId.OID, uInt32);
  map.set(PgTypeId.XID, uInt32);
  map.set(PgTypeId.XID8, uInt64);
  map.set(PgTypeId.FLOAT4, float32);
  map.set(PgTypeId.FLOAT8, float64);
  map.set(PgTypeId.DATE, date);
  map.set(PgTypeId.TIME, time);
  map.set(PgTypeId.TIMESTAMP, timestamp);
  map.set(PgTypeId.TIMESTAMPTZ, timestamptz);
  map.set(PgTypeId.NUMERIC, numeric);
  map.set(PgTypeId.BPCHAR, text);
  map.set(PgTypeId.VARCHAR, text);
  map.set(PgTypeId.XML, text);
  map.set(PgTypeId.JSON, json);
  map.set(PgTypeId.JSONB, jsonb);
  map.set(PgTypeId.UUID, uuid);
  map.set(PgTypeId.BIT, bitText);
  map.set(PgTypeId.VARBIT, bitText);
  map.set(PgTypeId.REGCLASS, {
    ...uInt32,
    // The text representation may be a relation name instead of an OID.
    decodeText: (value) => (/^\d+$/.test(value) ? Number(value) : value),
  });
  map.set(PgTypeId.INET, inet);
  map.set(PgTypeId.MACADDR, macaddr);
  map.set(PgTypeId.MACADDR8, macaddr);
  map.set(PgTypeId.VOID, voidDecoder);
  map.set(PgTypeId.UNKNOWN, text);

  return map;
}

/** Resolve the scalar decoder from the statement's own map, then derive true arrays. */
export function getSqlDataDecoder(
  getter: PgDataTypeDecoderGetter,
  field: FieldInfo,
  array?: PgArrayDecodeContext,
): PgColumnDataDecoder {
  const context = array ?? (field.typeId === undefined ? undefined : DEFAULT_PG_TYPE_MAP.getArrayContext(field.typeId));
  const typeId = context?.elementTypeId ?? field.typeId;
  const decoder = typeId === undefined ? undefined : getPgDataDecoder(getter, typeId);
  if (!decoder) throw new NoDecoderError(field.typeId, field.name, field.index, field.typeOID);
  return context ? arrayDecoder(context, decoder) : decoder;
}

/**
 * 默认列解码器映射；函数条目需为每列调用一次，以隔离分段解码状态。
 * 真实数组类型自动使用元素 TypeId 的标量解码器，不需要单独注册。数组返回普通或嵌套的 JavaScript 数组，不保留 PostgreSQL 下标起点。
 * date、timestamp 和 timestamptz 的无穷值返回数字 Infinity 或 -Infinity，有限值返回对应的 Temporal 对象。
 * date、timestamp 和 timestamptz 的文本解码仅支持 PostgreSQL `DateStyle` 的 `ISO` 输出样式；二进制解码不受此设置影响。
 * @public
 * @since 0.3.0
 */
export const PG_DATA_DECODER_V1: PgDataTypeDecoderMap = createDataDecoderV1();
