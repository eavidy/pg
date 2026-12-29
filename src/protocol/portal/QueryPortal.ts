import { ReceiverType } from "./QueryTask.ts";
import { ReadableBuffer } from "@internal/ReadBuffer.ts";
import { getPgDataDecoder, type PgColumnDataDecoder, type PgDataTypeDecoderGetter } from "@/codec.ts";
import { skipData } from "../parsers/common.ts";
import { FieldInfo, QueryOptions, QueryResult } from "@/interface/Query.ts";
import { decodeUTF16String } from "@internal/string.ts";
import { DecodeRowDescriptionResult, RowDescriptionDecoder } from "./RowDescriptionDecoder.ts";
import { DataRowDecoder } from "./DataRowDecoder.ts";
import { PgSessionRecoverableError } from "@internal/error.ts";
import { NoDecoderError } from "@/error.ts";
import { DEFAULT_PG_TYPE_MAP, type PgTypeMap, type PgArrayDecodeContext } from "@/type_map.ts";
import { PgNoticeFields } from "@/interface/protocol.ts";

export type QueryPortalOptions = Pick<QueryOptions, "onNotice"> & {
  /** 如果不指定，则不解码结果行。 */
  decoder?: PgDataTypeDecoderGetter | ((field: FieldInfo, array?: PgArrayDecodeContext) => PgColumnDataDecoder);
};
export type PortalSuccessResult = number | null;
export type PortalResult = number | null | Error;

export class QueryPortal<D = unknown> {
  private decoder: QueryPortalOptions["decoder"];
  readonly portalName?: string;
  typeMap: PgTypeMap = DEFAULT_PG_TYPE_MAP;
  suspended = false;
  parseCompleted: boolean = false;
  bindCompleted: boolean = false;
  fields?: DecodeRowDescriptionResult[];
  private dataRowDecoder?: DataRowDecoder<Record<string, unknown>>;
  private decodeError?: PgSessionRecoverableError;
  rows: D[] = [];
  receivedRows = 0;
  private retainFirstRow = false;
  notices: PgNoticeFields[] = [];
  /** 如果存在， 表示 Portal 是 commandComplete 或 errorResponse */
  result?: PortalResult;
  get error(): Error | undefined {
    return this.result instanceof Error ? this.result : undefined;
  }
  get rowCount(): number | undefined | null {
    if (this.result instanceof Error) return undefined;
    return this.result;
  }

  onNotice?: (info: PgNoticeFields) => void;

  constructor(
    readonly taskType: ReceiverType.ExtendedQuery | ReceiverType.SimpleQuery,
    options: QueryPortalOptions,
  ) {
    this.onNotice = options.onNotice;
    this.decoder = options.decoder;
  }
  setListener(
    onComplete?: (result: PortalSuccessResult) => void,
    onError?: (error: unknown) => void,
    onSuspended?: () => void,
  ) {
    this.onComplete = onComplete;
    this.#onError = onError;
    this.onSuspended = onSuspended;
  }
  resetRows() {
    this.rows = [];
    this.receivedRows = 0;
    this.notices = [];
  }
  keepFirstRow() {
    this.retainFirstRow = true;
  }
  dataRowComplete() {
    this.receivedRows++;
  }
  skipDecodeRow() {
    this.decoder = undefined;
    this.dataRowDecoder = undefined;
  }

  #onError?: (error: unknown) => void;
  private onComplete?: (result: PortalSuccessResult) => void;
  private onSuspended?: () => void;
  reject(error: unknown) {
    this.setError(error instanceof Error ? error : new Error(String(error)));
  }

  reset() {
    // 只有简单查询才需要重置这些状态
    this.rows = [];
    this.receivedRows = 0;
    this.notices = [];
    this.result = undefined;
    this.decodeError = undefined;
    this.fields = undefined;
    this.dataRowDecoder = undefined;
    this.rowDescriptionDecoder.reset();
  }

  private readonly rowDescriptionDecoder = new RowDescriptionDecoder();
  rowDescription(reader: ReadableBuffer, remainingByteLength: number): void {
    const fields = this.rowDescriptionDecoder.next(reader);
    if (!fields) return;
    this.fields = fields;
    for (const field of fields) field.typeId = this.typeMap.getTypeId(field.typeOID);
    const decoder = this.decoder;
    if (!decoder) return;
    const map = this.typeMap;
    try {
      const decoders = fields.map((field): PgColumnDataDecoder => {
        const array = field.typeId === undefined ? undefined : map.getArrayContext(field.typeId);
        const columnDecoder =
          typeof decoder === "function"
            ? decoder(field, array)
            : field.typeId === undefined
              ? undefined
              : getPgDataDecoder(decoder, field.typeId, array);
        if (!columnDecoder) throw new NoDecoderError(field.typeId, field.name, field.index, field.typeOID);
        return columnDecoder;
      });
      this.dataRowDecoder = new DataRowDecoder(decoders, fields);
    } catch (error) {
      // Metadata is fully consumed. Drain this query instead of destroying a synchronized connection.
      this.decodeError =
        error instanceof PgSessionRecoverableError
          ? error
          : new PgSessionRecoverableError("Failed to initialize a PostgreSQL result decoder", { cause: error });
      this.dataRowDecoder = undefined;
    }
  }

  dataRow(reader: ReadableBuffer, remainingByteLength: number): void {
    if (this.decodeError || !this.dataRowDecoder || (this.retainFirstRow && this.rows.length !== 0))
      return skipData(reader, remainingByteLength);
    let row: unknown;
    const start = reader.readableStart;
    try {
      row = this.dataRowDecoder.next(reader, remainingByteLength);
    } catch (error) {
      this.decodeError = new PgSessionRecoverableError("Failed to decode a PostgreSQL result row", { cause: error });
      const remaining = remainingByteLength - (reader.readableStart - start);
      return skipData(reader, Math.max(0, remaining));
    }
    if (row === undefined) return;
    this.dataRowDecoder.reset();
    this.rows.push(row as D);
  }
  notice(info: PgNoticeFields) {
    this.notices.push(info);
    this.onNotice?.(info);
  }

  commandComplete(body: Uint8Array): void {
    const rowCount = decodeRowCount(decodeUTF16String(body)) ?? null;
    if (this.decodeError) return this.#onError?.(this.decodeError);
    this.onComplete?.(rowCount);
  }
  emptyQueryResponse(): void {
    const error = new PgSessionRecoverableError(
      "PostgreSQL reported an empty query; supply at least one SQL statement",
    );
    this.result = error;
    this.#onError?.(error);
  }
  setError(error: Error): void {
    this.result = error;
    this.#onError?.(error);
  }
  portalSuspended(): void {
    this.suspended = true;
    if (this.decodeError) return this.#onError?.(this.decodeError);
    this.onSuspended?.();
  }
}

function decodeRowCount(commandTag: string): number | null {
  const match = / (\d+)\0?$/.exec(commandTag);
  return match ? Number(match[1]) : null;
}
export type QueryParserResult<T = unknown> = Pick<QueryResult<T>, "rows" | "notices" | "rowCount"> & {
  fields: readonly Readonly<DecodeRowDescriptionResult>[];
  completed: boolean;
};
