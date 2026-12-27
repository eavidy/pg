# 默认编解码器

`@asla/pg/sql` 提供 `JS_DATA_ENCODER_V1` 和 `PG_DATA_DECODER_V1`，分别用于参数和结果列。

| JavaScript 参数                                                      | 默认 PostgreSQL 类型        |
| -------------------------------------------------------------------- | --------------------------- |
| `string`、`boolean`                                                  | `text`、`bool`              |
| 整数 `number`、非整数 `number`                                       | `int4`、`float8`            |
| `bigint`、`Uint8Array`                                               | `int8`、`bytea`             |
| 普通对象                                                             | `jsonb`                     |
| `Temporal.PlainDate`、`Temporal.PlainTime`、`Temporal.PlainDateTime` | `date`、`time`、`timestamp` |
| `Date`、`Temporal.Instant`                                           | `timestamptz`               |

`null` 绑定为 SQL NULL。超出 `int4` 范围的整数不要依赖默认整数编码；需要 `int8` 时使用范围内的 `bigint`。

结果按 PostgreSQL 类型解码。例如，`int2` 和 `int4` 返回 `number`，`int8` 返回 `bigint`，`numeric` 返回字符串以避免隐式丢失精度。有限的 `date`、`timestamp`、`timestamptz` 返回相应 Temporal 值，无穷值返回数字 `Infinity` 或 `-Infinity`。扩展类型没有匹配解码器时，请注册自定义解码器或在 SQL 中转换为受支持的类型。

对于内置数组类型，文本和二进制结果均解码为 JavaScript 数组：例如 `int4[]` 返回 `number[]`（元素也可以是 `null`），`int8[]` 的非空元素返回 `bigint`。多维数组返回嵌套数组，空数组返回 `[]`，整个 SQL NULL 列返回 `null`。PostgreSQL 数组的非默认下标起点不保留，JavaScript 数组仍从 0 开始。此行为仅适用于结果解码，不改变默认参数编码规则。
