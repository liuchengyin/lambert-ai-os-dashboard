# 记忆卡片 V1 交接

- 分支：`codex/memory-cards-v1`，基于 `ecdc869` 并合并阿里云现有 `index.html` / `shared-sync/account-ui.mjs` 后续修复。
- 功能：卡组书架、卡片增删改查、搜索与标签筛选、FSRS 翻面评分、撤销、学习记录、CSV/JSON 导入预览与导出。复习事件按独立 ID 追加；同一账号沿用 `WorkspaceJournal` 的本地队列、墓碑和同步状态。
- 数据库：`202612060001_memory_cards.sql` 给原有 `lambert_items` 增加三种类型，并限制复习事件为不可变插入；不清理原数据。
- 模型：DeepSeek `deepseek-flash` 真调用两次，分别是设计草稿和调度逻辑审查；建议经 Codex 复核后整合。GLM 未调用。
- 测试：`node --test tests/memory-cards.test.mjs tests/shared-sync/journal.test.mjs tests/shared-sync/import-plan.test.mjs tests/shared-sync/documents.test.mjs` 通过 19 项；本地无头 Chrome 操作建卡组、建卡、翻面、评分、撤销通过。
- 待核验：生产原账号与手机跨设备同步、断网补传、无 VPN 手机网络，以及导入导出在用户真实数据上的表现。
- 部署：待阿里云静态资源发布及线上验收后更新。
