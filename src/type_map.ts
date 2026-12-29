import { PgOID } from "./const/pg_oid.ts";

/**
 * PostgreSQL 类型的逻辑标识；内置类型使用固定的 schema 限定名称，自定义类型可使用独立标识。
 * 与数据库分配的 OID 不同，同一逻辑类型标识可跨数据库使用。
 * @public
 * @since 0.3.2
 */
export type PgTypeId = string;

/**
 * 由执行连接提供的数组类型上下文。二进制数组头中的元素 OID 由协议层映射到 TypeId。
 * @public
 * @since 0.3.2
 */
export type PgArrayDecodeContext = {
  readonly elementTypeId: PgTypeId;
  readonly delimiter: string;
  /** 将包含完整 12 字节数组头的视图中的元素类型解析为逻辑标识。 */
  readElementTypeId(header: DataView): PgTypeId | undefined;
};

/**
 * 内置 PostgreSQL 类型的逻辑标识。数组使用元素标识加 []，不依赖数据库内部数组名称。
 * @public
 * @since 0.3.2
 */
export const PgTypeId = {
  VOID: "pg_catalog.void",
  BOOL: "pg_catalog.bool",
  BYTEA: "pg_catalog.bytea",
  CHAR: "pg_catalog.char",
  NAME: "pg_catalog.name",
  INT8: "pg_catalog.int8",
  INT2: "pg_catalog.int2",
  INT4: "pg_catalog.int4",
  TEXT: "pg_catalog.text",
  OID: "pg_catalog.oid",
  XID: "pg_catalog.xid",
  XID8: "pg_catalog.xid8",
  FLOAT4: "pg_catalog.float4",
  FLOAT8: "pg_catalog.float8",
  DATE: "pg_catalog.date",
  TIME: "pg_catalog.time",
  TIMESTAMP: "pg_catalog.timestamp",
  TIMESTAMPTZ: "pg_catalog.timestamptz",
  TIMETZ: "pg_catalog.timetz",
  NUMERIC: "pg_catalog.numeric",
  BPCHAR: "pg_catalog.bpchar",
  VARCHAR: "pg_catalog.varchar",
  XML: "pg_catalog.xml",
  JSON: "pg_catalog.json",
  JSONB: "pg_catalog.jsonb",
  UUID: "pg_catalog.uuid",
  BIT: "pg_catalog.bit",
  VARBIT: "pg_catalog.varbit",
  REGCLASS: "pg_catalog.regclass",
  INET: "pg_catalog.inet",
  MACADDR: "pg_catalog.macaddr",
  MACADDR8: "pg_catalog.macaddr8",
  RECORD: "pg_catalog.record",
  UNKNOWN: "pg_catalog.unknown",
  ARRAY_BOOL: "pg_catalog.bool[]",
  ARRAY_BYTEA: "pg_catalog.bytea[]",
  ARRAY_CHAR: "pg_catalog.char[]",
  ARRAY_NAME: "pg_catalog.name[]",
  ARRAY_OID: "pg_catalog.oid[]",
  ARRAY_XID: "pg_catalog.xid[]",
  ARRAY_XID8: "pg_catalog.xid8[]",
  ARRAY_INT8: "pg_catalog.int8[]",
  ARRAY_INT2: "pg_catalog.int2[]",
  ARRAY_INT4: "pg_catalog.int4[]",
  ARRAY_FLOAT4: "pg_catalog.float4[]",
  ARRAY_FLOAT8: "pg_catalog.float8[]",
  ARRAY_TEXT: "pg_catalog.text[]",
  ARRAY_BPCHAR: "pg_catalog.bpchar[]",
  ARRAY_VARCHAR: "pg_catalog.varchar[]",
  ARRAY_XML: "pg_catalog.xml[]",
  ARRAY_DATE: "pg_catalog.date[]",
  ARRAY_TIMESTAMP: "pg_catalog.timestamp[]",
  ARRAY_TIMESTAMPTZ: "pg_catalog.timestamptz[]",
  ARRAY_INTERVAL: "pg_catalog.interval[]",
  ARRAY_TIME: "pg_catalog.time[]",
  ARRAY_TIMETZ: "pg_catalog.timetz[]",
  ARRAY_NUMERIC: "pg_catalog.numeric[]",
  ARRAY_JSON: "pg_catalog.json[]",
  ARRAY_JSONB: "pg_catalog.jsonb[]",
  ARRAY_UUID: "pg_catalog.uuid[]",
  INTERVAL: "pg_catalog.interval",
  ARRAY_INET: "pg_catalog.inet[]",
  ARRAY_MACADDR: "pg_catalog.macaddr[]",
  ARRAY_MACADDR8: "pg_catalog.macaddr8[]",
  ARRAY_REGCLASS: "pg_catalog.regclass[]",
  ARRAY_BIT: "pg_catalog.bit[]",
  ARRAY_VARBIT: "pg_catalog.varbit[]",
} as const;

/**
 * 按 PostgreSQL schema 与类型名称生成逻辑标识。各名称分段独立编码，保留大小写及特殊字符。
 * @public
 * @since 0.3.2
 */
export function createPgTypeId(schema: string, name: string): PgTypeId {
  if (!schema || !name || schema.includes("\0") || name.includes("\0")) {
    throw new TypeError("PostgreSQL schema and type names must be nonempty and cannot contain NUL");
  }
  return quoteName(schema) + "." + quoteName(name);
}

function quoteName(name: string): string {
  return /^[a-z_][a-z0-9_$]*$/.test(name) ? name : '"' + name.replaceAll('"', '""') + '"';
}

/**
 * 从元素逻辑标识构造 PostgreSQL 数组标识。
 * @public
 * @since 0.3.2
 */
export function createPgArrayTypeId(elementTypeId: PgTypeId): PgTypeId {
  return elementTypeId + "[]";
}

/**
 * 一个数据库中的 PostgreSQL 类型映射条目。
 * @public
 * @since 0.3.2
 */
export type PgTypeInfo = {
  readonly oid: number;
  readonly typeId: PgTypeId;
  /** 仅真正的 PostgreSQL 数组类型具有该字段。 */
  readonly elementTypeId?: PgTypeId;
  /** 数组文本表示中的元素分隔符，缺省为逗号。 */
  readonly delimiter?: string;
};

/**
 * PostgreSQL OID 与逻辑类型标识间的双向映射。默认包含已知内置类型。
 * 构造后不可修改，可在确定数据库类型映射一致的多个连接间共享。
 * @public
 * @since 0.3.2
 */
export class PgTypeMap {
  #byOid = new Map<number, PgTypeInfo>();
  #byTypeId = new Map<PgTypeId, PgTypeInfo>();

  /**
   * @param entries 此数据库的附加映射；重复且一致的条目允许存在。
   * @throws OID 或 TypeId 无效，或两个条目相互冲突。
   */
  constructor(entries: Iterable<PgTypeInfo> = []) {
    for (const info of BUILTIN_TYPE_INFO) this.#register(info);
    for (const info of entries) this.#register(info);
    for (const info of this.#byOid.values()) {
      if (info.elementTypeId !== undefined && !this.#byTypeId.has(info.elementTypeId)) {
        throw new TypeError(`Missing element type mapping for ${info.typeId}: ${info.elementTypeId}`);
      }
    }
  }

  #register(info: PgTypeInfo) {
    const { oid, typeId, elementTypeId, delimiter } = info;
    if (!Number.isInteger(oid) || oid <= 0 || oid > 0xffffffff || typeof typeId !== "string" || !typeId) {
      throw new TypeError("Invalid PostgreSQL type mapping");
    }
    if (delimiter !== undefined && (elementTypeId === undefined || delimiter.length !== 1)) {
      throw new TypeError(`Invalid array delimiter for ${typeId}`);
    }
    if (elementTypeId === typeId) throw new TypeError(`Array element type cannot refer to itself: ${typeId}`);
    const oldOid = this.#byOid.get(oid);
    const oldId = this.#byTypeId.get(typeId);
    if ((oldOid && oldOid.typeId !== typeId) || (oldId && oldId.oid !== oid)) {
      throw new TypeError(`Conflicting PostgreSQL type mapping: ${typeId} (OID ${oid})`);
    }
    if (oldOid && (oldOid.elementTypeId !== elementTypeId || (oldOid.delimiter ?? ",") !== (delimiter ?? ","))) {
      throw new TypeError(`Conflicting PostgreSQL array type metadata: ${typeId}`);
    }
    const entry = Object.freeze({ oid, typeId, elementTypeId, delimiter });
    this.#byOid.set(oid, entry);
    this.#byTypeId.set(typeId, entry);
  }

  /** 查询指定 OID 的类型元数据；未知 OID 返回 undefined。 */
  getByOid(oid: number): PgTypeInfo | undefined {
    return this.#byOid.get(oid);
  }

  /** 查询指定 TypeId 的类型元数据；未知标识返回 undefined。 */
  getByTypeId(typeId: PgTypeId): PgTypeInfo | undefined {
    return this.#byTypeId.get(typeId);
  }

  /** 获取已映射的逻辑类型标识。 */
  getTypeId(oid: number): PgTypeId | undefined {
    return this.getByOid(oid)?.typeId;
  }

  /** 获取当前数据库内的 OID。 */
  getOid(typeId: PgTypeId): number | undefined {
    return this.getByTypeId(typeId)?.oid;
  }

  /** 为真实数组类型取得元素标识、分隔符与二进制头校验上下文。 */
  getArrayContext(typeId: PgTypeId): PgArrayDecodeContext | undefined {
    const info = this.#byTypeId.get(typeId);
    if (info?.elementTypeId === undefined) return undefined;
    return {
      elementTypeId: info.elementTypeId,
      delimiter: info.delimiter ?? ",",
      readElementTypeId: (header) => this.getTypeId(header.getUint32(8)),
    };
  }

  /** 遍历映射中的类型元数据。 */
  [Symbol.iterator](): IterableIterator<PgTypeInfo> {
    return this.#byOid.values();
  }
}

const BUILTIN_TYPE_INFO: PgTypeInfo[] = Object.keys(PgTypeId).map((name) => {
  const key = name as keyof typeof PgTypeId;
  const typeId = PgTypeId[key];
  const oid = PgOID[key];
  if (name.startsWith("ARRAY_")) {
    const elementKey = name.slice(6) as keyof typeof PgTypeId;
    return { oid, typeId, elementTypeId: PgTypeId[elementKey], delimiter: "," };
  }
  return { oid, typeId };
});

export const DEFAULT_PG_TYPE_MAP = new PgTypeMap();
