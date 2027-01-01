# @asla/pg 待优化清单

标记：**已确认**＝实施方向已认可；**待验证**＝候选方案尚需实验；**待定**＝尚未决定 API 或语义；**审查发现**＝根据基线代码发现的风险，需要复现后修正。P0/P1/P2 是建议优先级，不代表用户已确认排期。依赖项先于关联行为变更，不要破坏已有版本。

## P0：正确性、安全和避免静默错误

- [x] **01 · OID 与 TypeId 分离（D01，已确认）**。定义稳定逻辑类型标识及双向映射接口，连接认证后提供可选异步初始化，使用已知基础类型安全查询系统表；将映射挂载连接而非池全局，允许同库共享。SQL 子包导出查询类型元数据的语句。对自定义类型名、schema、数组、扩展、域类型的身份归一化及未知映射明确规则。编码器产出逻辑目标类型；发送 Parse 前解析当前数据库的参数 OID。结果列解析后将 OID 映射为 TypeId 再选 codec。TypeId 具体表示、OID=0/NULL 的处理、映射更新接口和自定义名称冲突仍需设计。
  - 验收：两个独立数据库创建具有相同语义但不同 OID 的自定义类型；同一 SQL 封装在不同连接取得一致 JS 类型并正确编码；同库可共享映射，不串库；映射失败不将连接交给业务。
- [x] **02 · Decoder 严格失败（D04，已确认，依赖 01）**。改造 `src/sql/QueryableTemplateStatement.ts`、`src/sql/SqlBuilder.ts` 的默认 text 回退：未知类型抛 NoDecoderError；文本/二进制都不得隐式猜测。明确获取原始文本/字节的显式 codec。动态枚举必须具备正确注册方式后再删除历史回退。错误发生后安全 drain/sync 或销毁连接。
  - 验收：未知文本与二进制类型拒绝、显式原始 codec 可用、动态枚举正常、下一条查询仍安全。
- [ ] **03 · SQL 原生片段与标识符（D11，已确认）**。替换 `SqlBuilder.raw()` 返回 boxed String、`QueryableTemplateStatement` 的 instanceof String 判断；使用仅显式片段工厂能生成的运行时标记。支持 identifier 安全转义（双引号加倍，分别引用 schema/table），验证非法标识符输入；保持绑定参数。调试 `toSql()` 仅供诊断，审查意外泄露参数的日志路径。
  - 验收：普通字符串、boxed String、包含引号的值均不得变为原生 SQL；合法 raw 和限定名正确；恶意标识符不能改变 SQL 结构。
- [ ] **04 · 数值编码边界（D03，审查发现）**。`src/sql/js_data_encoder.ts` 整数默认选择 int32 编码器，需验证 int32 上下限、int64 范围、非安全整数、NaN/Infinity、负零的行为；溢出不得静默截断。V1 文档已提醒 int4 范围问题。超范围整数采用哪种显式/自动编码策略应单独决定，不能默认把 number 的丢失精度当成有效结果。
- [x] **05 · 完整执行语义与错误归属（D06/D14，已确认）**。当前 `QueryReader.firstRow()` 使用 Execute 限制 1 行后关闭 portal；改为 maxRows=0、只解码首行、继续跳过后续 DataRow，直到完整响应。row 检查恰好一行且完整执行，避免为错误行数缓存所有数据；execute、rowCount、info、rows 均保持完整执行。明确先读到首行、后续行失败时仍 reject。CommandComplete 返回的行数不等于客户端实际保留的结果数量。
  - 验收：多行 SELECT 带可验证副作用时 firstRow/execute 完成全部 SQL；后续行失败不得返回首行成功；零行、唯一行、多行测试。
- [ ] **06 · 认证限制、无明文泄漏（D13，已确认）**。TCP TLS 默认仍关闭，要求 TLS 时协商或证书验证失败应拒绝，不回退。增加 requireAuth/require_auth 同类配置及自动跟随服务端已支持方式的模式；明确禁止未保护链路明文密码的默认规则与用户显式允许的接口。支持自定义 transport 对受保护状态的明确信任；服务端要求不允许的方式时，在发送密码/证明前拒绝。SASL 机制选择与认证策略应一致。
  - 验收：明文密码请求在未保护传输默认被拒；显式允许才发送；SCRAM 正常；TLS 验证失败拒绝；仅允许 SCRAM 时拒绝其他认证。审查 channel binding、证书身份验证及协议 3.2 取消安全，后续另排实现。
- [ ] **07 · 连接回收与状态确认（D08/D10/D14，审查发现）**。基线 `PgPoolConnection.release()` 未显式检查 `#isLocked`，需验证活动事务/游标未结束就归还时的行为，防止会话被其他请求借走。确认 ReadyForQuery/同步完成后才允许安全复用；出错时区分可恢复与需销毁。COMMIT 返回 ROLLBACK 必须拒绝。连接断开后不得自动重放已发送查询。
  - 验收：提前 release、异常 dispose、事务失败、游标中断、解码失败、网络中断、pipeline 错误恢复均不会串用连接或报告虚假的成功。

## P1：架构和公共 API

- [ ] **08 · 查询提交方式重构并基准测试（D06，待验证）**。基线 QueryReader 非 thenable 且延迟执行；实现候选原型：
  - A：调用 query 即提交，默认发送 Describe 以备读取；直接 await 默认 void，调用 rows 等必须同步选择。
  - B：调用 query 即登记执行顺序，每连接批次仅调度一次微任务，锁定同步选择的结果模式后按需发送 Describe（execute、rowCount 无需；info/rows/row/firstRow 需要），所有普通 Execute maxRows=0。
  - 两者：重复 await 共享一次执行；晚选结果模式 reject（固定同步边界，而非收到 BindComplete/网络速度）；未消费失败遵循普通 Promise 语义。微任务方案必须确保 query/commit/rollback 等调用顺序，特别是同一事务内 Promise.all 混用 thenable 和 rows、连接池排队以及连接创建场景。
  - 对比现有发送方式、候选 A/B。用 asyncannon 在相同 Node、PG、连接数、查询、并发配置、预热和测量窗口运行多轮，覆盖单条串行、短 SQL 高并发、长短混合、流水线、事务。记录 QPS/P50/P99、内存、socket 写次数及协议往返数。验证零额外网络 RTT，不能只看平均吞吐。根据结果选方案；不提前承诺性能收益或正式 API 签名。
- [ ] **09 · 显式参数目标 TypeId（D03，已确认，依赖 01）**。允许同一 JS 类型有多个目标 PG codec（例如 string→枚举/text、数组→jsonb/int4[]/text[]），对无法确定的值清晰报错。API 名称待设计，不把示例 `sql.param()` 当作承诺。是否接受显式服务端推断模式也未决定。
- [x] **10 · 默认 map TS 只读（D01，已确认）**。V1 encoder 与 decoder 均以 TypeScript 只读类型暴露，可复制后扩展，不在运行时冻结。SQL builder 显式选择映射，连接不会覆盖语句的 codec；调用方需为不同规则使用独立的自定义映射。
- [ ] **11 · 数组 codec 与标量一致（D01/D05，已确认）**。基线内置数组已支持 text/binary、多维、NULL、跨缓冲区；动态自定义数组应由 OID↔TypeId 元数据和元素映射统一支持。审查数组 decoder 构建时捕获标量实现导致覆盖不一致的风险；支持明确的无损下标 codec 与参数数组扩展。元素顺序、嵌套、空值、分隔符及转义均应验证。
  - 本分支进度：数组解码采用方案 A，由元素 TypeId 和标量 codec 自动派生；默认不支持显式注册覆盖数组 decoder。参数数组编码与无损专用表示仍待实现。
- [ ] **12 · 可选结果校验（D02，部分待定）**。在 QueryableStatement 增加可选运行时规则，未经配置不进行逐行校验；不强制依赖 schema 库。明确静态推导与实际行结构（当前 `__infer?` 是列类型元组的 phantom 方法）。校验失败时按 D14 恢复协议。尚未决定是否允许校验规则转换结果；保留两种方案进行后续设计。
- [ ] **13 · 流式读取与普通 API 清晰分离（D07，已确认）**。普通 QueryReader 的异步迭代当前先缓存所有行；移除该误导性接口，保留完整结果读取。使用 conn.open/Cursor 支持真正分批；保证 iterator 提前退出或报错时释放 portal/独占连接。审查 reduce/map 等辅助操作的内存语义，在文档明确是否缓冲。
- [ ] **14 · 回调式事务（D08，已确认）**。复用核心事务和资源释放能力；正常回调发起 commit，异常 rollback；服务器提交结果验证；默认不重试。测试未 await 的已提交语句在 commit 前保持执行顺序，回调失败和回滚失败错误归属。
- [ ] **15 · 池级流水线和公平性（D09，已确认原则；审查发现）**。保持默认关闭，按配置/单查询开启及深度限制。审查 `PgPool.#onSessionIdle` 批量唤醒等待者时流水线名额是否正确预留（目前循环参考 pendingQueyNumber，需实测异步调度下是否过量分配）；验证队头阻塞、排队顺序、Sync 边界及独占连接。明确 Infinity 配置的资源风险。
- [ ] **16 · PostgreSQL 专用无损类型（D12，已确认）**。为 timetz、interval 设计精确数据结构及 text/binary 双向 codec；interval 保留独立的月/日/微秒（可混合正负），及时区偏移，避免强行转 Temporal.Duration。审查 DateStyle、BC/五位年份、24:00:00、infinity 等已文档化边界；无法准确表达时明确报告或选专用结构，不做隐式有损转换。确定 codec 版本后再公布稳定映射。

## P2：扩展与文档

- [ ] **17 · 可选连接清理钩子（D10，已确认）**。可配置归还前清理，会话状态由调用方负责；默认无 DISCARD ALL。钩子失败应避免连接继续复用；明确对 prepared statements、LISTEN、SET、临时表等的影响。
- [ ] **18 · 补齐协议能力（原仓库 TODO.md）**。认证重构、通知消息、LISTEN/NOTIFY 订阅、COPY、协议 3.2 等现有待办继续保留。NOTIFY 与 NoticeResponse 不混淆；协议 3.2 取消密钥长度与旧协议协商需兼容。undefined 参数策略仍待定，遵循 D03 不隐式猜测。消息和取消接口具体行为尚未进入此次讨论。
- [ ] **19 · 其他实现审查（建议，非已确认新 API）**。检查 PreparedStatement 绑定值的生命周期与可变字节引用；解码字段重名时的对象覆盖行为；普通与多语句查询结果类型/执行模式统一性；日志避免暴露参数和密码。每项先复现或证实需求，再提出修改。
- [ ] **20 · 文档、兼容性、发布（全部原则）**。将设计文档和迁移指南跟随实现更新；明确已实现/未实现，旧版本 codec 的稳定承诺、新 API 的破坏性变动、弃用期限。任何改动先对照 D01–D14。遵循仓库 AGENTS.md 对测试及公共签名的要求（需要时在临时环境验证，不擅自提交新测试）；优先保障真实 PostgreSQL 兼容性，再做性能优化。

## 尚未定案的重点

1. QueryableStatement 的运行时规则是否同时承担转换（D02）。
2. TypeId 的具体类型、命名与数组/域映射规则、缓存刷新 API（D01/D05）。
3. 同步模式选择的具体实现；立即发送且默认 Describe vs 微任务按需 Describe，以原型与实测决定（D06）。
4. 数值超范围、歧义参数显式表示的具体 API，以及明确 codec 版本（D03/D12）。
5. 认证选项命名、自动模式、受保护自定义传输声明和机制选择实现（D13）。

建议实施顺序：先完成安全边界和 TypeId 基础；同步修复 query 完整执行与资源归还；验证查询原型后再迁移 API；最后完善可选能力、迁移文档和发布。任何未授权的实现、提交、PR、发布均不属于本次文档工作。

## 主要源码定位

- `src/sql/SqlBuilder.ts`、`src/sql/QueryableTemplateStatement.ts`、`src/sql/js_data_encoder.ts`、`src/sql/pg_data_decoder.ts`、`src/codec.ts`
- `src/class/Queryable.ts`、`src/class/PreparedStatement.ts`、`src/class/_impl/QueryReader.ts`、`src/class/_impl/QueryOperation.ts`
- `src/class/PgConnection.ts`、`src/class/PgPool.ts`、`src/protocol/portal/DataRowDecoder.ts`
- `docs/guide/sql/default-codecs.md`、`docs/guide/queries.md`、`docs/guide/connection.md`、`docs/guide/transaction.md`、`docs/guide/cursor.md`、`TODO.md`

源码定位均基于所列基准提交。如分支继续变化，应重新核对，不把旧发现当作当前缺陷。
