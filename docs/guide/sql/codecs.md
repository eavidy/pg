# 编解码器

复制默认映射后再扩展，避免影响其他 SQL 生成器。

## 参数编码

`JsDataEncoder` 用于固定字节长度的值；`JsDataEncoderFactory` 可按参数值计算长度并分段写入。编码器要提供 PostgreSQL 逻辑类型标识 TypeId、文本表示，以及实际二进制写入逻辑。写入后应推进 `writer.writeOffset`。完成前声明的字节数必须与实际写入相符。

映射可按 JavaScript 类型名、对象构造函数或 `setJsDataTypeFlag()` 指定的标记查找。映射条目也可以是根据具体值选择编码器的函数。

## 结果解码

连接将结果列 OID 映射为 TypeId，SQL 语句以 TypeId 查找解码器。简单查询使用文本解码，扩展查询使用二进制解码。读取二进制时检查可读字节数并推进 `reader.readableStart`；字节暂时不足时返回 `undefined`。为需要跨多次读取保存状态的解码器注册工厂，以隔离每列的状态。

下面复制默认映射，并让 `int4` 结果返回字符串：

```ts
import { PgTypeId, type PgColumnDataDecoder } from "@asla/pg";
import { createSqlBuilder, JS_DATA_ENCODER_V1, PG_DATA_DECODER_V1 } from "@asla/pg/sql";

const int4AsText: PgColumnDataDecoder<string> = {
  decodeText: (value) => value,
  decodeBinary(reader) {
    if (reader.readableLength < 4) return undefined;
    const value = reader.view.getInt32(reader.readableStart);
    reader.readableStart += 4;
    return String(value);
  },
};

const decoders = new Map(PG_DATA_DECODER_V1);
decoders.set(PgTypeId.INT4, int4AsText);
const sql = createSqlBuilder(JS_DATA_ENCODER_V1, decoders);
```

迁移旧版自定义 codec 时，将 encoder 的 `oid` 属性改为 `typeId`，将 decoder 映射的键从 `PgOID` 改为 `PgTypeId`。查询结果元数据仍保留实际 `typeOID` 供诊断，codec 选择不再依赖它。

## 自定义数据库类型

内置类型使用 `PgTypeId` 中的常量；动态类型通过连接上的 `PgTypeMap` 解析。使用 `typeMap: loadPgTypeMap` 在认证完成后查询系统类型目录，或提供自定义异步函数返回映射。映射属于实际数据库，不要跨不同数据库无条件共享。

例如，对已创建的 `app.status` 枚举使用 text codec：

```ts
import { connectFromNet, createPgTypeId, PgTypeId } from "@asla/pg";
import { createSqlBuilder, JS_DATA_ENCODER_V1, PG_DATA_DECODER_V1, loadPgTypeMap } from "@asla/pg/sql";

const decoders = new Map(PG_DATA_DECODER_V1);
decoders.set(createPgTypeId("app", "status"), PG_DATA_DECODER_V1.get(PgTypeId.TEXT)!);
const sql = createSqlBuilder(JS_DATA_ENCODER_V1, decoders);

await using conn = await connectFromNet({
  hostname: "127.0.0.1",
  port: 5432,
  user: "postgres",
  database: "app",
  typeMap: loadPgTypeMap,
});

const rows = await conn
  .query(sql`SELECT 'active'::app.status AS status,
  ARRAY['active'::app.status] AS statuses`)
  .rows();
```

数组解码自动复用当前 SQL builder 的元素 decoder，表中的真实数组类型元数据由连接提供。无需单独注册数组 codec；替换元素 decoder 就同时改变标量和数组元素的解码行为。自定义数组元素编码不属于本功能；默认参数编码仍不支持 JS 数组。

`PG_TYPE_CATALOG_QUERY` 是可单独执行的目录查询语句，`createPgTypeMapFromCatalog()` 可根据查询结果构造映射。也可直接用 `new PgTypeMap(entries)` 指定逻辑标识、实际 OID 和数组元素信息，自定义参数编码器的 `typeId` 应与映射一致。参数 OID 在发送查询前解析，未知映射会拒绝提交。

如果应用迁移时重建了类型，需要重新初始化连接的映射。没有匹配的结果解码器时抛出 `NoDecoderError`，不会自动回退 UTF-8 字符串。
