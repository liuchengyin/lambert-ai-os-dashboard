# 书籍学习卡册（陈文思《写给数据产品经理新人的工作笔记》）交接

更新时间：2026-12-19（北京时间）。执行者：WorkBuddy。

## 1. 任务目标与边界

- 目标：把陈文思《写给数据产品经理新人的工作笔记》做成可导入、可复习、可实践练习的书籍学习卡册，接入 Lambert OS 现有「记忆卡片」网页模块，并沿用现有账号与云同步数据（`shared-sync/`、Supabase `public.lambert_items`）。
- 本轮先交付第 3 章「需求沟通过程」15 张卡片与可验收页面，其余章节后续扩充；不一次堆几百张。
- 未做生产发布（按用户要求等明确指令）；未改动主工作区 `lambert-ai-os-dashboard` 的未提交修改；未改每日任务、英语听力等无关模块；没有清空或迁移任何旧数据。
- 证据等级：本轮验证为「Node 单元/集成测试」+「本地 dev-server 浏览器自动化（模拟云端 REST 路由）」。**真实 Supabase 账号同步、真实设备、Android APK、线上环境均未验收**。

## 2. 接手盘点（改动前）

- 网页架构：仓库根静态 HTML/CSS/JS，`index.html` + `#lambert-app-scripts` 动态加载历史模块；不是 Next.js/React。
- 卡片记忆基线：仅在功能分支 `codex/memory-study-ui-20261208` @ `4197014`（基于 `codex/memory-cards-v1` @ `11de037`，对应草稿 PR #141/#142），**不在 main，也不在 `mobile/` / Android App**。文件：`memory-cards.js`、`memory-cards-core.mjs`、`memory-cards-ui.mjs`、`memory-cards.css`、`tests/memory-cards.test.mjs`、`vendor/ts-fsrs-5.4.1/`。
- 数据：沿用 `card_decks` / `cards` / `card_reviews` 三个既有 kind，走 `WorkspaceJournal` 本地队列、墓碑、待上传队列与 `lambert_apply_mutation` 幂等合并；表结构迁移 `supabase/migrations/202612060001_memory_cards.sql`，`card_reviews` 为不可变插入。无需新增迁移。
- 账号/同步：`shared-sync/account-ui.mjs` 提供登录、账号隔离、`statusDetail()`；本地 `npm run dev` 的 `/api/account-config` 固定为 `{configured:false}`，只能体验本地模式，不代表真实账号云联调。
- 工作区隔离：主仓库 `/Users/liu/Documents/ChatGPT/工作台OS项目/lambert-ai-os-dashboard` 保留原有未提交修改；本轮在独立 worktree `/Users/liu/Documents/ChatGPT/工作台OS项目/lambert-books-worktree` 开发。
- 书籍素材：用户提供的 EPUB 位于 `/Users/liu/Downloads/写给数据产品经理新人的工作笔记 (陈文思) (z-library.sk, 1lib.sk, z-lib.sk).epub`；解析第 3 章正文与图表到工作区外 `.workbuddy/book-work/ch3_raw.md`（不入库、不重新分发原文）。本轮卡片覆盖 3.1.1~3.1.4、3.2.1~3.2.3、3.3.1~3.3.3、3.4。

## 3. 分支与提交

- 分支：`feat/web-book-cards-20261219`（worktree：`lambert-books-worktree`）。
- 起点：`origin/codex/memory-study-ui-20261208` @ `4197014`；已合入 `origin/main` @ `80a4347` 的最新交接规则/盘点文档（合并提交 `59dec90`，解决 `AGENTS.md` 冲突并保留双方内容）。
- 功能提交：`9cd2d8f feat(memory): book study deck import, practice cards and cloud sync status`（卡片格式/UI/同步状态/第 3 章卡册/单元测试/浏览器测试）。
- 本交接文档位于同一分支的后续提交；未合并、未部署。推送与 PR 状态见第 9 节。

## 4. 本次修改范围与文件

| 文件 | 变更摘要 |
|---|---|
| `memory-cards-core.mjs` | 新增 `lambert-memory-cards` v2 书籍卡册格式（`kind:'book-deck'`）；`validateBookCard` 必填校验与字段定位；`planBookImport` 预览/错误列表/按唯一 ID 识别重复；`skip` 原样保留、`update` 仅更新内容字段并保留 `note`/`practice`/`createdAt` 与复习事件；`exportBookDocument` 支持导出卡册（不含个人记录）与含 `reviews`/`schedules` 备份；`queueFor`（不收录实践卡、支持按章节）、`deckProgress`、`chapterSummary`、`wrongCards`、撤销事件 `effectiveEvents` 均兼容实践卡；v1 JSON/CSV 兼容解析。 |
| `memory-cards-ui.mjs` | 书架/卡组/学习/实践/学习记录/导入预览/卡片预览/编辑表单完整视图；卡组显示进度条、今日待复习、章节学习与章节错题强化、实践卡列表、浏览搜索与章节/类型/标签筛选；导入先预览（卡册、章节、类型分布、样例、全部错误、去重策略）再写入并回显新增/更新/跳过/失败；理解卡/判断卡四档 FSRS 评分、撤销、错题强化；实践卡个人作答 textarea 600ms 防抖 + blur 自动保存到本机、「查看参考做法」不自动完成、手动「标记已完成/改回待练习」、上一张/下一张；行内代码与 ``` 代码块（SQL 横向滚动）；`syncWidget` 显示保存/同步状态并提供「重试同步」；`sessionStorage` 恢复学习/实践会话与草稿；修正学习记录页返回按钮文案。 |
| `memory-cards.css` | 进度条、章节/实践区、筛选与错误列表、代码块（含学习页 `pre` 横向滚动修复，解决 390px SQL 溢出）、手机/平板响应式与减少动效。 |
| `shared-sync/account-ui.mjs` | `statusDetail()` 同步出错时优先于 `pending` 展示「同步未完成 · 本机已保存/本机数据已保留 · 点击重试」，不再被「待上传」掩盖；新增并导出 `window.LambertAccount.syncNow()` 供页面内重试。 |
| `index.html`、`memory-cards.js` | 静态资源缓存版本更新为 `20261219-book1`。 |
| `book-cards/data-pm-notes-ch03.json` | 第 3 章卡册导入文件：1 个卡册 `book-data-pm-notes` + 15 张卡（理解卡 6、判断卡 5、实践卡 4）。每张含唯一 ID、卡册、章节、类型、正面、背面、补充解释、来源小节、标签；自编业务案例放 `example` 并以「【自编练习·非书中原文】」开头；书中观点在答案/补充解释中标注。场景结合国际物流、履约指标、KA 看板、EDI 等。 |
| `tests/book-cards.test.mjs` | 6 个 Node 测试：卡册完整性/预览、校验错误与重复 ID、跳到/更新保留记录、实践卡不入 FSRS、错题撤销、导出与备份恢复。 |
| `tests/book-cards-browser.mjs` | 基于本地 dev-server + 系统 Chrome（Playwright `channel:'chrome'`，缺省回退内置 Chromium）的端到端自动化，覆盖第 5 节列表；云端部分在网络层拦截模拟 Supabase `/auth/v1/*`、`/rest/v1/lambert_items`、`/rpc/lambert_apply_mutation`。 |

未改动：`mobile/`、`android/`、任务/项目/复盘/听力等业务模块、Supabase 迁移与生产配置；未新增或修改依赖清单。本地 `node_modules` 为 `npm run setup` 建立的工具依赖符号链接，未提交。

## 5. 实际测试与结果

1. Node 测试：`node --test tests/memory-cards.test.mjs tests/book-cards.test.mjs` → **10/10 通过**（含原有记忆卡片测试与新增 6 项）；`npm run check` → **8/8 通过**。
2. 浏览器自动化：`node tests/book-cards-browser.mjs` → **21 个步骤全部 PASS**（2026-12-19 本地实测；Playwright 自带 Chromium 在本机未下载成功，使用系统 Google Chrome 驱动）。覆盖并实际观察：
   - 本地模式导入：错误文件预览显示 10 有效 / 5 失败，逐条列出第 N 张卡片及字段原因（背面、类型、标签、来源、文件内重复 ID），不写入 localStorage；第 3 章文件预览显示书名/作者、1 个章节、理解卡 6/判断卡 5/实践卡 4、3 条样例，确认后提示「新增 15、更新 0、跳过 0、失败 0」并写入 15 张。
   - 卡组与浏览：进度 0%、11 张学习卡 + 4 张实践卡、章节列表、搜索（EDI）、类型/章节筛选；预览标注「背面答案（书中观点）」「补充解释（书中观点整理）」「业务案例（自编练习，非书中原文）」「来源小节」，实践卡 p03 的 SQL 代码块可滚动阅读。
   - 学习：翻面显示答案/解释/案例/来源与四档评分；选「记得」后进度 +1、进入下一张；刷新页面后学习会话与评分记录恢复；撤销评分写入 `undoOf` 事件并恢复原卡；选「忘记」后卡组/章节/学习记录显示错题，错题强化完成后返回卡组，错题统计按有效评分保留。
   - 实践卡：输入作答 600ms 内自动保存并显示「作答已保存到本机」；查看参考做法仍为「待练习」，不产生 `card_reviews`；手动「标记已完成」后状态变为已完成、作答保留、仍无评分事件；刷新后仍停留在第 2/4 张实践练习并恢复草稿；卡架总进度 13%。
   - 重复导入：相同文件默认跳过显示「新增 0、更新 0、跳过 15、失败 0」，内容/笔记/作答/状态/事件不变；修改 u01 正面背面后切到「更新」显示「更新 1、跳过 14」，只更新内容并保留个人笔记、`createdAt`、实践卡 p01 的已完成状态与作答、复习记录数量不变。
   - 导出：同时下载 JSON 与 CSV（CSV 16 行含多行单元格，解析为 12 列）；卡册导出不含 `note`/`practice`/`reviews`；学习备份含 4 条评分事件（含撤销）、15 条计划与个人笔记/作答。
   - 响应式：桌面 1440px、手机 390px、平板 820px 的卡架/卡组/学习正反面/实践含 SQL/导入预览均无横向溢出（修复学习页补充区 `pre` 覆盖 `overflow-x:auto` 导致的 390px SQL 溢出）。
   - 云同步（模拟云端，非真实 Supabase）：沿用 `account.html` 邮箱密码登录流程后，电脑端导入 15 张写入 `card_decks`/`cards`；RPC 失败后页面显示「同步未完成 · 本机已保存 · 待上传 1 条 · 点击重试」且不显示已同步，点击「重试同步」后评分上传且只上传一次；手机端 390px 登录同账号看到同一卡册与进度（已学 1/11、进度 7%）；手机端作答在离线时提示「离线 · 本机已保存」，联网后补传成功；手机端标记完成后，电脑端触发云端更新刷新，读到已完成状态与同一作答、复习记录与进度 13%，`card_reviews` 仍只有 1 条，实践卡未产生评分；全程无卡片模块运行时错误。
3. **未实测 / 不能宣称**：真实 Supabase 项目登录与两端同步、真实手机/平板/Android WebView、生产域名页面、真机网络断连恢复、Android APK 编译安装。模拟云端测试只证明现有同步代码与页面联动逻辑通过。

## 6. 如何启动与体验

- 进入 worktree：`cd "/Users/liu/Documents/ChatGPT/工作台OS项目/lambert-books-worktree"`。
- 启动本地预览：`npm run dev`，浏览器打开 `http://127.0.0.1:8765/` → 左侧「记忆卡片」→「导入卡册」→ 选择 `book-cards/data-pm-notes-ch03.json` → 查看预览 → 「确认导入」。
- 本地预览为未配置账号的本地模式：数据只保存在当前浏览器 localStorage，不连接真实云端；导入文件也可在已部署且 `/api/account-config` 已配置的账号环境导入，届时沿用原账号同步。
- 复跑测试：
  - `node --test tests/memory-cards.test.mjs tests/book-cards.test.mjs`
  - `node tests/book-cards-browser.mjs`（需要本机 Chrome；或先完成 Playwright Chromium 安装）
  - `npm run check`

## 7. 未完成、阻塞与下一步

1. **推送/PR 与审查**：功能提交在本地分支，按仓库规则应推送并以 `codex/memory-study-ui-20261208` 为基线开 PR（详见第 9 节）；未合并 main。
2. **Android / mobile 卡片入口（关键缺口）**：本轮盘点确认 `mobile/` 与 `android/` 原本就没有卡片记忆模块；用户要求与安卓手机、vivo Pad 3 的卡片模块共用同一套账户数据，要真正在 App 内闭环，需要把卡片 UI/路由接入 `mobile/`、确认 WebView 账号桥接，再执行 `npm run android:bundle` 与 APK 构建、真机验收。当前跨端一致性只在两个浏览器上下文（1440 桌面 + 390 手机视口）经模拟云端验证。
3. **真实云端验收**：需在已配置 `/api/account-config` 的环境用真实账号实测导入、断网补传、两端刷新与冲突处理；线上当前运行版本仍是 `20261208-study1`，未包含本轮改动。
4. **生产发布**：按用户要求未执行。发布前需备份线上现有文件（基线记录在 `docs/handover/app-inventory-20261219.md`），只更新相关静态资源并核对版本参数；不要整站覆盖，不做数据库清空/迁移。
5. **内容扩充**：仅完成第 3 章 15 张卡片；其余章节需要继续从 EPUB 正文提炼，保持「书中观点」与「自编业务案例」分开标注，并逐批导入验收，避免一次堆量。第 3 章卡片内容仍建议业务/产品同事抽样校对表述准确性（本轮已按 EPUB 原文整理，但未做人工审校）。
6. **遗留小项**：`memory-cards-ui.mjs` 中统计页错题数按历史有效低分计数（强化后用「记得」不会自动清除历史错题计数），如产品希望「强化一次即移出错题」需另行调整模型并补测试；本地 `npm run setup -- --browser` 因 Chromium 下载耗时长被终止，未确认本机自带 Chromium 安装完成。

## 8. 数据安全与回滚

- 未修改数据库表结构，未执行任何清库/覆盖操作；新增卡片使用原有 `card_decks`/`cards`/`card_reviews` 记录与 `id`，旧记录按 `WorkspaceJournal` 合并。
- 回滚代码：`git revert 9cd2d8f`（或切回 `4197014`/`59dec90`）；已导入的书籍卡册可在卡组页「删除卡组」或在账号内移除对应记录，其他任务/听力/旧卡片数据不受影响。

## 9. 交付状态

- 已完成：本地功能实现与自动化测试、分支/功能提交、第 3 章导入文件、交接文档。
- 未完成：推送/PR 状态、合并、部署、真实云/真机/Android App 接入（见第 7 节）。
- 下一步执行者：先核对远端分支是否已推送及 PR 状态，再按第 7 节顺序完成真实账号验证 / App 接入 / 章节扩充；生产发布必须等用户明确指令。
