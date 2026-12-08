# 记忆卡片学习页 UI 交接（2026-12-08）

- 分支：`codex/memory-study-ui-20261208`，基于 `codex/memory-cards-v1` 的 `11de037`；草稿 PR #142 以卡片 V1 分支为目标。开始修改前确认 `/var/www/lambert` 的 `index.html`、`memory-cards.js`、`memory-cards-ui.mjs` 和 `memory-cards.css` SHA-256 与分支一致。
- 范围：只调整学习页结构与样式，并更新静态资源版本号。FSRS、卡组与卡片数据、复习事件格式、账号和同步写入逻辑保持原有实现。
- 界面：进入学习时暂时收起桌面导航，离开时恢复；移除全局日期与重复同步状态；显示真实队列进度；中央 720px 叠卡、短题居中/长题左对齐；翻面后按实际字段显示答案及补充内容；四种评分显示 `intervals()` 的实时结果。每日新卡上限收进设置弹层；撤销保留；手机评分两列；支持减少动态效果。
- 连续学习：本轮起点放在当前浏览器标签的 `sessionStorage`，按账号键隔离，刷新后继续学习；完成页统计本轮有效复习事件。此 UI 会话数据不写入云端，云端卡组和复习事件仍由原同步系统维护。
- 模型：使用服务器现有 `ai:assist` 对 DeepSeek `deepseek-flash` 调用 1 次，返回 `provider_output_incomplete`，未产出可用代码。用量账本最后记录状态 `failed`、输入 1290 / 输出 1536 / 总计 2826 tokens；本次实现由 Codex 编写和集成，没有冒称 DeepSeek 产出。
- 验证：`node --test tests/memory-cards.test.mjs tests/shared-sync/journal.test.mjs tests/shared-sync/import-plan.test.mjs tests/shared-sync/documents.test.mjs` 19 项通过。隔离访客 Chrome 实操设置/快捷键、翻面、四种评分展示、云端刷新提示、快速连点防重、撤销、再次评分、刷新继续、导航恢复、长答案及 390px 手机视口无横向溢出通过。手机检查是浏览器视口模拟，非真实手机网络。
- 截图：`artifacts/before-desktop-front.png`、`artifacts/before-mobile-answer.png`、`artifacts/after-desktop-front.png`、`artifacts/after-mobile-answer.png`；线上实际页面截图 `artifacts/live-desktop-front.png`、`artifacts/live-mobile-answer.png`。测试卡组为隔离访客数据，未使用生产账号卡片。
- 部署：静态资源来自代码提交 `762d30c`，入口 `https://139.196.254.121/?view=memory-cards`。上线前再次核对四个目标文件与分支基线哈希一致；备份后逐个原子替换，`nginx -t` 前后均通过。公网 `index.html`、`memory-cards.js`、`memory-cards-ui.mjs`、`memory-cards.css` 均返回 HTTP 200；隔离访客 Chrome 在公网实际页面完成建卡、翻面、评分防重、撤销、刷新继续及手机视口检查。
- 回滚：备份目录 `/home/admin/lambert-deploy/backups/memory-study-ui-20261208-762d30c` 包含四个发布前文件。按 `memory-cards-ui.mjs`、`memory-cards.css`、`memory-cards.js`、`index.html` 顺序复制回 `/var/www/lambert` 并运行 `nginx -t` 即可恢复原学习页；没有迁移或修改用户数据。
- 未验证：原账号跨设备、真实手机移动网络和断网补传在本次 UI 发布后尚未重新实测；隔离访客浏览器检查不能代替这些验收项。
