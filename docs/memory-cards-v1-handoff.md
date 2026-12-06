# 记忆卡片 V1 交接

- 分支：`codex/memory-cards-v1`，基于 `ecdc869` 并合并阿里云现有 `index.html` / `shared-sync/account-ui.mjs` 后续修复。
- 功能：卡组书架、卡片增删改查、搜索与标签筛选、FSRS 翻面评分、撤销、学习记录、CSV/JSON 导入预览与导出。复习事件按独立 ID 追加；同一账号沿用 `WorkspaceJournal` 的本地队列、墓碑和同步状态。
- 数据库：`202612060001_memory_cards.sql` 给原有 `lambert_items` 增加三种类型，并限制复习事件为不可变插入；不清理原数据。
- 模型：DeepSeek `deepseek-flash` 真调用两次：设计草稿 3077 输入 / 827 输出 = 3904 tokens，调度逻辑审查 1708 输入 / 1410 输出 = 3118 tokens，总计 7022 tokens。第二次建议中重复键归一化、撤销目标校验与固定上海日界线已整合；“撤销撤销”建议未采用，因为 V1 只允许撤销评分。GLM 未调用。
- 测试：`node --test tests/memory-cards.test.mjs tests/shared-sync/journal.test.mjs tests/shared-sync/import-plan.test.mjs tests/shared-sync/documents.test.mjs` 通过 19 项；本地无头 Chrome 操作建卡组、建卡、翻面、评分、撤销通过。
- 待核验：生产原账号与手机跨设备同步、断网补传、无 VPN 手机网络，以及导入导出在用户真实数据上的表现。
- 部署：阿里云静态资源已发布，提交 `af3b750`，入口 `https://139.196.254.121/?view=memory-cards`，草稿 PR #141。线上 Nginx 校验通过，相关 6 个资源与首页返回 HTTP 200；隔离访客 Chrome 看到书架，并导入 20 张测试卡（重复 1、错误 1），独立重开后 20 张仍在本机。此验证不代表原账号同步已通过。
- 回滚：备份目录 `/home/admin/lambert-deploy/backups/memory-cards-v1-20261207-af3b750` 保留发布前 6 个旧文件；还原这些文件即可移除入口并恢复原同步代码。新增静态资源可暂留；数据库迁移为加法且保留旧数据，回滚页面时无需删表或删数据。
