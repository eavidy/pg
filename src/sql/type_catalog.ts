import { createPgArrayTypeId, createPgTypeId, PgTypeMap, type PgTypeInfo, type SingleQueryOperation } from "@asla/pg";
import { createSqlBuilder } from "./SqlBuilder.ts";
import { JS_DATA_ENCODER_V1 } from "./js_data_encoder.ts";
import { PG_DATA_DECODER_V1 } from "./pg_data_decoder.ts";

/**
 * 查询 PostgreSQL 系统类型目录的字段。
 * @public
 * @since 0.3.2
 */
export type PgTypeCatalogRow = {
  oid: number;
  schema: string;
  name: string;
  arrayOid: number;
  delimiter: string;
};

/**
 * 查询当前数据库类型目录的可复用语句。仅使用内置类型解码器，不依赖动态类型映射。
 * @public
 * @since 0.3.2
 */
export const PG_TYPE_CATALOG_QUERY = createSqlBuilder(new Map(JS_DATA_ENCODER_V1), new Map(PG_DATA_DECODER_V1)).create<
  [["oid", number], ["schema", string], ["name", string], ["arrayOid", number], ["delimiter", string]]
>(`SELECT t.oid, n.nspname::pg_catalog.text AS schema, t.typname::pg_catalog.text AS name,
      t.typarray AS "arrayOid", t.typdelim::pg_catalog.text AS delimiter
      FROM pg_catalog.pg_type AS t
      JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace`);

/**
 * 从系统目录查询结果生成当前数据库的类型映射。真实数组由元素类型的 typarray 识别，
 * 不依赖数组名称；所有类型名均按 schema 限定。调用方可自行构造 PgTypeMap 使用其他标识策略。
 * @public
 * @since 0.3.2
 */
export function createPgTypeMapFromCatalog(rows: readonly PgTypeCatalogRow[]): PgTypeMap {
  const arrayElements = new Map<number, PgTypeCatalogRow>();
  for (const row of rows) {
    if (row.arrayOid !== 0) arrayElements.set(row.arrayOid, row);
  }
  const entries: PgTypeInfo[] = rows.map((row) => {
    const element = arrayElements.get(row.oid);
    if (element) {
      const elementTypeId = createPgTypeId(element.schema, element.name);
      return { oid: row.oid, typeId: createPgArrayTypeId(elementTypeId), elementTypeId, delimiter: element.delimiter };
    }
    return { oid: row.oid, typeId: createPgTypeId(row.schema, row.name) };
  });
  return new PgTypeMap(entries);
}

/**
 * 查询类型目录并创建映射；适合作为连接的 typeMap 初始化函数。
 * @returns 目录查询成功且映射构建完成时兑现；查询或映射冲突时拒绝。
 * @public
 * @since 0.3.2
 */
export async function loadPgTypeMap(connection: SingleQueryOperation): Promise<PgTypeMap> {
  return createPgTypeMapFromCatalog(await connection.query(PG_TYPE_CATALOG_QUERY).rows());
}
