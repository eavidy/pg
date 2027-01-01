/**
 * PostgreSQL 内置数据类型的对象标识符（OID）。扩展和自定义类型的 OID 由数据库动态分配。
 * @see https://www.postgresql.org/docs/current/datatype.html
 * @public
 * @since 0.3.0
 */
export enum PgOID {
  VOID = 2278,
  BOOL = 16,
  BYTEA = 17,
  CHAR = 18,
  NAME = 19,
  INT8 = 20,
  INT2 = 21,
  INT4 = 23,
  TEXT = 25,
  OID = 26,
  XID = 28,
  XID8 = 5069,
  FLOAT4 = 700,
  FLOAT8 = 701,
  DATE = 1082,
  TIME = 1083,
  TIMESTAMP = 1114,
  TIMESTAMPTZ = 1184,
  TIMETZ = 1266,
  NUMERIC = 1700,
  BPCHAR = 1042,
  VARCHAR = 1043,
  XML = 142,
  JSON = 114,
  JSONB = 3802,
  UUID = 2950,
  BIT = 1560,
  VARBIT = 1562,
  REGCLASS = 2205,
  INET = 869,
  MACADDR = 829,
  MACADDR8 = 774,
  RECORD = 2249,
  UNKNOWN = 705,

  ARRAY_BOOL = 1000,
  /** @since 0.3.2 */
  ARRAY_BYTEA = 1001,
  /** @since 0.3.2 */
  ARRAY_CHAR = 1002,
  /** @since 0.3.2 */
  ARRAY_NAME = 1003,
  /** @since 0.3.2 */
  ARRAY_OID = 1028,
  /** @since 0.3.2 */
  ARRAY_XID = 1011,
  /** @since 0.3.2 */
  ARRAY_XID8 = 271,
  ARRAY_INT8 = 1016,
  ARRAY_INT2 = 1005,
  ARRAY_INT4 = 1007,
  ARRAY_FLOAT4 = 1021,
  ARRAY_FLOAT8 = 1022,
  ARRAY_TEXT = 1009,
  /** @since 0.3.2 */
  ARRAY_BPCHAR = 1014,
  ARRAY_VARCHAR = 1015,
  /** @since 0.3.2 */
  ARRAY_XML = 143,
  ARRAY_DATE = 1182,
  ARRAY_TIMESTAMP = 1115,
  ARRAY_TIMESTAMPTZ = 1185,
  ARRAY_INTERVAL = 1187,
  ARRAY_TIME = 1183,
  ARRAY_TIMETZ = 1270,
  ARRAY_NUMERIC = 1231,
  ARRAY_JSON = 199,
  ARRAY_JSONB = 3807,
  ARRAY_UUID = 2951,
  INTERVAL = 1186,
  ARRAY_INET = 1041,
  /** @since 0.3.2 */
  ARRAY_MACADDR = 1040,
  /** @since 0.3.2 */
  ARRAY_MACADDR8 = 775,
  /** @since 0.3.2 */
  ARRAY_REGCLASS = 2210,
  ARRAY_BIT = 1561,
  ARRAY_VARBIT = 1563,
}
