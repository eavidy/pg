# Issue tracker: GitHub

工单和需求规格都放在 eavidy/pg 的 GitHub Issues。首次创建前用
`gh repo view --json nameWithOwner` 核对目标；若不一致，先确认目标仓库。

**PRs as a request surface: no.** 外部 PR 不进入工单分流队列。

## 工单操作

- 发布：`gh issue create --title "..." --body-file -`，从标准输入传入正文。
- 读取：`gh issue view <n> --json number,title,body,labels,comments`。
- 筛选：`gh issue list --state open`，按需加 `--label`。
- 标签：`gh issue edit <n> --add-label "..."` 或 `--remove-label "..."`。
- 关闭：先用 `gh issue comment <n> --body "..."` 说明原因，再用 `gh issue close <n>`。

## 父子关系与阻塞

以下 API 路径相对于 `repos/eavidy/pg/`。用 `gh api` 调用。
路径用工单号；请求体中的 ID 用 `gh api repos/eavidy/pg/issues/<n> --jq .id` 获取。

- 子工单：向 `issues/<parent>/sub_issues` 发送 POST，传 `-F sub_issue_id=<子工单ID>`。
  不支持时，在子工单正文开头写 `Part of #<parent>`，并在父工单任务列表中引用。
- 阻塞：向 `issues/<child>/dependencies/blocked_by` 发送 POST，传 `-F issue_id=<阻塞工单ID>`。
  不支持时，在正文开头写 `Blocked by: #<n>, #<n>`。所有阻塞工单关闭后才可开始。

## Wayfinder

地图工单标记为 `wayfinder:map`，子工单按类型标记为 `wayfinder:research`、
`wayfinder:prototype`、`wayfinder:grilling` 或 `wayfinder:task`。
按地图顺序选取首个未关闭、无人认领且无未解决阻塞的子工单，用
`gh issue edit <n> --add-assignee @me` 认领。完成后评论、关闭，并将结论和链接写回地图的
`## Decisions so far`。
