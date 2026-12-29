import type { PgArrayDecodeContext } from "@/type_map.ts";
import type { PgColumnDataDecoder, PgDataTypeDecoderGetter } from "@/codec.ts";
import type { FieldInfo, RowDefined, SqlStatements } from "@/interface/Query.ts";
import type { PreparedStatement } from "./PreparedStatement.ts";

/**
 * 携带结果列定义和结果列解码器的单条预备语句。
 * @public
 * @since 0.3.0
 */
export interface QueryableStatement<T extends RowDefined = RowDefined> {
  readonly preparedStatement: PreparedStatement;
  /** 仅用于类型推导，无需实现。 */
  __infer?(value: T): void;
  /** 按逻辑 TypeId 或字段元数据为每个需要解码的结果列提供解码器。 */
  readonly getDecoder:
    | PgDataTypeDecoderGetter
    | ((field: FieldInfo, array?: PgArrayDecodeContext) => PgColumnDataDecoder);
}

/**
 * 包含 SQL 文本和列解码器的简单查询输入。
 * @public
 * @since 0.3.0
 */
export type QueryableStatements = {
  readonly statements: SqlStatements;
  /**
   * 为每个结果集里需要解码的列提供解码器。
   */
  readonly getDecoder:
    | PgDataTypeDecoderGetter
    | ((field: FieldInfo, array?: PgArrayDecodeContext) => PgColumnDataDecoder);
};
