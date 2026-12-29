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

结果按 PostgreSQL 类型解码。例如，`int2` 和 `int4` 返回 `number`，`int8` 返回 `bigint`，`numeric` 返回字符串以避免隐式丢失精度。没有匹配的解码器时抛出 `NoDecoderError`；请注册自定义解码器或在 SQL 中转换为受支持的类型。

对于元素具有解码器且连接已映射的数组类型，文本和二进制结果均解码为 JavaScript 数组：例如 `int4[]` 返回 `number[]`（元素也可以是 `null`），`int8[]` 的非空元素返回 `bigint`。多维数组返回嵌套数组，空数组返回 `[]`，整个 SQL NULL 列返回 `null`。PostgreSQL 数组的非默认下标起点不保留，JavaScript 数组仍从 0 开始。数组自动从元素 TypeId 派生，标量解码规则变更也适用于数组元素。此行为仅适用于结果解码，不改变默认参数编码规则。

## 日期和时间的结果解码

| PostgreSQL 类型 | 支持的文本输出示例              | 有限值的返回类型         |
| --------------- | ------------------------------- | ------------------------ |
| `date`          | `2026-12-28`                    | `Temporal.PlainDate`     |
| `time`          | `09:05:03.123456`               | `Temporal.PlainTime`     |
| `timestamp`     | `2026-12-28 09:05:03.123456`    | `Temporal.PlainDateTime` |
| `timestamptz`   | `2026-12-28 09:05:03.123456+08` | `Temporal.Instant`       |

- `date`、`timestamp` 和 `timestamptz` 的文本解码仅支持 PostgreSQL `DateStyle` 为 `ISO` 时输出的四位公元年份（`0001`～`9999`），不支持带 `BC` 后缀的日期或超过四位的年份。时间中的小数秒可省略，最多 6 位。`timestamptz` 的数字时区偏移用于确定瞬间，本身不保留在结果中。
- 二进制解码不受 `DateStyle` 或四位年份限制，但有限值必须能用对应的 Temporal 类型表示。`date`、`timestamp` 和 `timestamptz` 的 `infinity` 和 `-infinity` 在两种格式下都返回数字 `Infinity` 和 `-Infinity`。
- `time` 的文本格式是 `HH:mm:ss`，可带小数秒，不含时区，也不受 `DateStyle` 影响。PostgreSQL 允许 `24:00:00`，但 `Temporal.PlainTime` 无法表示它，文本和二进制解码都会报错。
- `timetz`、`interval` 及其数组暂不支持结果解码。
