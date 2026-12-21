# 书籍学习卡册（陈文思《写给数据产品经理新人的工作笔记》）交接

更新时间：2026-12-21（北京时间）。执行者：WorkBuddy。

## 1. 任务目标与边界

- 目标：把陈文思《写给数据产品经理新人的工作笔记》做成可导入、可复习、可实践练习的书籍学习卡册，接入 Lambert OS 现有「记忆卡片」网页模块，并沿用现有账号与云同步数据（`shared-sync/`、Supabase `public.lambert_items`）。
- 本轮先交付第 3 章「需求沟通过程」15 张卡片与网页端可验收页面；后续已于同日追加移动端/Android 接入与 0.2.12 APK 构建，见 [app-cards-sync-20261221.md](app-cards-sync-20261221.md)。
- 未做生产发布（等用户验收通过后另行安排）；未改动主工作区 `lambert-ai-os-dashboard` 的未提交修改；未改每日任务、英语听力等无关模块；没有清空或迁移任何旧数据。
- 证据等级（本轮更新）：Node 单元/集成测试 + 本地浏览器自动化（模拟云端路由）+ **真实网络验收**（真实 Supabase 项目 `igfnaixnglgoftxmfnhk`、独立验收站、两个真实注册测试账号、不 mock 任何请求）。真实手机真机、Android App、线上生产域名页面仍未验收。

## 2. 接手盘点（改动前）

- 网页架构：仓库根静态 HTML/CSS/JS，`index.html` + `#lambert-app-scripts` 动态加载历史模块；不是 Next.js/React。
- 卡片记忆基线：分支依赖链
  - `feat/web-ai-handover-v1`（ecdc869）
  - ← PR #141 `codex/memory-cards-v1`（11de037，记忆卡片 V1：FSRS 复习与账号同步）
  - ← PR #142 `codex/memory-study-ui-20261208`（4197014，学习页沉浸式练习界面）
  - ← **本 PR #151 `feat/web-book-cards-20261219`**（基于 4197014，已合入 `origin/main` 80a4347 的合并提交 59dec90）
- **合并顺序**：按 PR #141 → PR #142 → PR #151 合并，保证卡片基础能力与本次书籍功能一起进入待发布版本；不要单独把 #151 合入 `main`。当前线上仍为旧版，合并后统一验收再发布。
- 数据：沿用 `card_decks` / `cards` / `card_reviews` 三个既有 kind，走 `WorkspaceJournal` 本地队列、墓碑、待上传队列与 `lambert_apply_mutation` 幂等合并；表结构迁移 `supabase/migrations/202612060001_memory_cards.sql`，`card_reviews` 为不可变插入。无需新增迁移。
- 账号/同步：`shared-sync/account-ui.mjs` 提供登录、账号隔离、`statusDetail()`；本轮为卡片状态补充 `syncNow()` 与同步错误提示优先级。
- 工作区隔离：主仓库 `/Users/liu/Documents/ChatGPT/工作台OS项目/lambert-ai-os-dashboard` 保留原有未提交修改；本轮在独立 worktree `/Users/liu/Documents/ChatGPT/工作台OS项目/lambert-books-worktree` 开发。
- 书籍素材：用户提供的 EPUB 位于 `/Users/liu/Downloads/写给数据产品经理新人的工作笔记 (陈文思) (z-library.sk, 1lib.sk, z-lib.sk).epub`；解析第 3 章正文与图表到工作区外 `.workbuddy/book-work/ch3_raw.md`（不入库、不重新分发原文）。图片表 3-1-1、表 3-4-1、表 3-4-2 已读图核对。

## 3. 分支、PR 与提交

- 分支：`feat/web-book-cards-20261219`（worktree：`lambert-books-worktree`）。
- **PR #151**：https://github.com/liuchengyin/lambert-ai-os-dashboard/pull/151
  - 目标分支 base：`codex/memory-study-ui-20261208`（不是 main）
  - 源分支 head：`feat/web-book-cards-20261219`（已推送；PR 状态 OPEN，MERGEABLE）
- 提交：
  - `59dec90` merge: bring latest handover docs from main into book-cards branch
  - `9cd2d8f` feat(memory): book study deck import, practice cards and cloud sync status
  - `58c2858` docs(handover): record book-cards chapter 3 delivery and verification
  - `0d90352` feat(memory): one-click chapter 3 deck import and source-labelled cards
  - 本交接文档更新为后续提交（同分支）

## 4. 本次修改范围与文件

| 文件 | 变更摘要 |
|---|---|
| `memory-cards-core.mjs` | 新增 `lambert-memory-cards` v2 书籍卡册格式（`kind:'book-deck'`）；`validateBookCard` 必填校验与字段定位；`planBookImport` 预览/错误列表/按唯一 ID 识别重复；`skip` 原样保留、`update` 仅更新内容字段并保留 `note`/`practice`/`createdAt` 与复习事件；`exportBookDocument` 支持导出卡册（不含个人记录）与含 `reviews`/`schedules` 备份；`queueFor`（不收录实践卡、支持按章节）、`deckProgress`、`chapterSummary`、`wrongCards`、撤销事件 `effectiveEvents` 均兼容实践卡；v1 JSON/CSV 兼容解析。 |
| `memory-cards-ui.mjs` | 书架/卡组/学习/实践/学习记录/导入预览/卡片预览/编辑表单完整视图；**一键导入第 3 章示例卡册**（空书架、书架工具栏、导入页均有入口，读取 `book-cards/data-pm-notes-ch03.json`，重复点击只跳过已有卡片，不覆盖笔记/作答/复习记录）；导入先预览再写入；理解卡/判断卡四档 FSRS 评分、撤销、错题强化；实践卡个人作答 600ms 防抖 + blur 自动保存、「查看参考做法」不自动完成、手动标记已完成；行内代码与 ``` 代码块（SQL 横向滚动）；`syncWidget` 显示保存/同步状态并提供「重试同步」；`sessionStorage` 恢复学习/实践会话。 |
| `memory-cards.css` | 进度条、章节/实践区、筛选与错误列表、代码块（含 390px SQL 溢出修复）、手机/平板响应式与减少动效。 |
| `shared-sync/account-ui.mjs` | `statusDetail()` 同步出错时优先于 `pending` 展示「同步未完成 · 本机已保存/本机数据已保留 · 点击重试」；新增并导出 `window.LambertAccount.syncNow()`。 |
| `index.html`、`memory-cards.js` | 静态资源缓存版本更新为 `20261219-book1`。 |
| `book-cards/data-pm-notes-ch03.json` | 第 3 章卡册导入文件：1 个卡册 `book-data-pm-notes` + 15 张卡（理解卡 6、判断卡 5、实践卡 4）。**本轮按 EPUB 原文逐卡修订**：`explanation` 以「书中观点整理：」开头；`example` 以「【自编练习·非书中原文】」开头；`source` 以 `3.x` 小节编号与标题开头；修正表 3-4-2 蓝色项、j04 共识周期、p03 自编可检查项与 SQL、u02 成书时间说明等。 |
| `scripts/build-netlify-static.py` | 放行 `book-cards/*.json` 静态资源；兼容基线分支账号配置 `credentials` 已是 `'same-origin'` 的两种状态。 |
| `scripts/netlify-public-root.json` | 根白名单补齐 `memory-cards-core.mjs`、`memory-cards-ui.mjs`、`memory-cards.css`、`memory-cards.js`。 |
| `tests/book-cards.test.mjs` | 7 个 Node 测试：卡册完整性/预览、校验错误与重复 ID、跳到/更新保留记录、实践卡不入 FSRS、错题撤销、导出与备份恢复、**第 3 章逐条来源小节与书中观点/自编练习分离校验**。 |
| `tests/book-cards-browser.mjs` | 本地 dev-server + 系统 Chrome 端到端自动化（现 22 步），新增「一键导入第 3 章示例卡册」步骤；云端部分在网络层拦截模拟 Supabase。 |
| `tests/book-cards-real-acceptance.mjs` | **新增真实网络验收脚本**：需环境变量 `BOOK_ACCEPTANCE_URL`、`BOOK_QA_ACCOUNTS`（两个真实账号 JSON 文件，保存在服务器外 `/tmp`）；不 mock 任何请求；覆盖登录、一键导入、电脑评分、手机端读取、实践作答、桌面刷新读取、账号 B 隔离、无运行时错误。 |

未改动：任务/项目/复盘/听力等业务模块、Supabase 迁移与生产配置；未新增或修改依赖清单。本地 `node_modules`、`netlify-dist`（worktree 内失败构建遗留的未跟踪目录）未提交。后续 App 侧改动与 Android 构建见 [app-cards-sync-20261221.md](app-cards-sync-20261221.md)。

## 5. 实际测试与结果

### 5.1 本地自动化（2026-12-21 复跑）

1. `node --test tests/memory-cards.test.mjs tests/book-cards.test.mjs` → **11/11 通过**（含第 3 章逐卡来源校验）。
2. `npm run check` → **8/8 通过**。
3. `node tests/book-cards-browser.mjs`（本地 + 云同步模拟）→ **22 步全部 PASS**（含一键导入：监听确认请求 `/book-cards/data-pm-notes-ch03.json`，首次新增 15、卡组页「导入」再次点击跳过 15，无模块错误）。
4. 静态构建审计：在独立暂存目录 `.acceptance-build-20261220/` 构建，`scripts/audit-netlify-assets.py` → `checked 272 missing []`（172 文件约 14MB）。未触碰 worktree 内 `netlify-dist/`。

### 5.2 真实网络跨端验收（2026-12-21，8/8 PASS）

- 验收站：**https://lambert-cards-acceptance.app.workbuddy.host/?sharecode=NCO7SII5XV**
  - WorkBuddy「发布为应用」独立临时沙箱，不是阿里云生产，未改生产任何文件。
  - `/api/account-config` 返回真实 Supabase 配置：`configured:true`、`url: https://igfnaixnglgoftxmfnhk.supabase.co`、`publishableKey: sb_publishable__mds4ayx…`、`siteUrl: https://139.196.254.121`。
  - 已核对线上静态文件 `memory-cards-ui.mjs`、`book-cards/data-pm-notes-ch03.json` 与分支内容逐字节一致。
- 真实测试账号：通过 `api.mail.tm` 临时邮箱 + 真实 Supabase 注册/验证码验证/设置密码流程创建两套账号（A/B），账号信息只保存在本机 `/tmp/lambert-qa-accounts-run3.json`，**未写入仓库**；本轮验收组账号：
  - 账号 A：`lambertqa2092a31c@euploading.com`（id `1e1a18f7-e9cf-4085-b1f9-01c1f72a24c4`）
  - 账号 B：`lambertqa5d6e89a9@euploading.com`（id `29cfa635-f8fe-4175-b0a4-0a61deaac2aa`）
- 运行命令：`BOOK_ACCEPTANCE_URL="https://lambert-cards-acceptance.app.workbuddy.host/?sharecode=NCO7SII5XV" BOOK_QA_ACCOUNTS="/tmp/lambert-qa-accounts-run3.json" node tests/book-cards-real-acceptance.mjs`
- 结果：**8/8 步骤 PASS，退出码 0**：
  1. **真实登录（账号A/电脑 1440px）**：真实邮箱密码登录 → 启用云端工作台 → 验收站 `/api/account-config` 连接真实 Supabase；初始书架为空、云端 0 张卡片。
  2. **一键导入示例卡册**：点击空书架「一键导入第3章示例卡册」→ 提示「第3章示例卡册导入完成：新增 15、更新 0、跳过 0、失败 0」→ 本地 1 卡册/15 卡 → 云端 REST 核对 `{decks:1, cards:15, reviews:0}`，卡册名与 `source` 含 `3.1.1`。
  3. **真实评分（电脑端）**：理解卡 u01 选「记得」→ 云端 `card_reviews` 1 条，`rating:3`、`cardId:dpm-ch03-u01`。
  4. **真实跨端（手机浏览器 390px，独立浏览器上下文）**：同账号登录 → 卡架看到《写给数据产品经理新人的工作笔记》· 陈文思、15 张卡片、已学 1/11；卡架与卡组页无横向溢出。
  5. **实践作答（手机浏览器）**：p01 填写真实作答 → 提示「作答已保存到本机」→ 云端 `cards/dpm-ch03-p01` 读到作答 → 点「标记已完成」→ 云端 `practice.status:'done'` 且作答保留，`card_reviews` 仍为 1（实践卡不产生评分）。
  6. **电脑端刷新读取手机端数据**：触发云端更新提示并按提示刷新收敛后，电脑端本地读到 p01 作答与 `done`、复习记录仍为账号 A 的 u01 评分；卡组摘要「已学 1/11 张 · 实践已完成 1/4 张」「学习进度 13%」，实践列表显示「已完成」，实践页回显手机端作答；全程无横向溢出。
  7. **不同账户隔离（账号B/独立浏览器）**：账号 B 登录后本地卡册/卡片/评分为空、显示空书架；云端 REST 只有工作区默认 `documents`（2 条），无任何 `card_decks`/`cards`/`card_reviews`，且不含账号 A 的作答文本；账号 B 导入自己的示例卡册后，云端 `{decks:1, cards:15, reviews:0}`，p01 为待练习、无作答无评分；账号 A 云端保持 `{decks:1, cards:15, reviews:1}`，p01 作答与 `done` 未被覆盖。
  8. **运行时错误**：电脑端、手机端、账号 B 均无 `memory-cards`/`shared-sync`/`account-ui` 相关页面错误。
- 独立 REST 复核（验收脚本之外再次直接查询真实 Supabase）：
  - 账号 A：`card_decks=1, cards=15, card_reviews=1, documents=2`；`p01` 版本 3，`practice={answer:"真实手机端作答：…", status:"done"}`；评分 `rating=3, card=dpm-ch03-u01`。
  - 账号 B：`card_decks=1, cards=15, card_reviews=0, documents=2`；`p01` 版本 1，`practice=null`。

### 5.3 未实测 / 不能宣称

- 真实手机/平板真机、Android WebView/APK 真机验收（0.2.12 APK 已构建，但真机未验证；见 [app-cards-sync-20261221.md](app-cards-sync-20261221.md)）。
- 阿里云生产域名上的本轮功能（未发布，线上仍是 `20261208-study1`）。
- 验收站上使用**新邮箱注册**或找回密码的完整邮件跳转（见剩余问题）。
- 真实弱网/断网恢复、多设备并发冲突处理未在真实 Supabase 上专门演练（模拟浏览器测试已覆盖离线提示与重试）。

## 6. 如何启动与体验

- **直接访问验收站（推荐）**：打开 https://lambert-cards-acceptance.app.workbuddy.host/?sharecode=NCO7SII5XV
  - 点击左侧「记忆卡片」，若未登录先点右上角/「我的账户」用真实邮箱密码登录并选择「使用云端工作台」；
  - 在空书架或书架工具栏点击「一键导入第3章示例卡册」，无需手动选择 JSON；导入后进入第 3 章卡组；
  - 可用电脑与手机浏览器分别登录同一账号，验证卡册、评分与实践作答同步。
- 本地预览：进入 worktree `cd "/Users/liu/Documents/ChatGPT/工作台OS项目/lambert-books-worktree"`，`npm run dev`，打开 `http://127.0.0.1:8765/`。本地为未配置账号的本地模式，只写 localStorage。
- 复跑测试：
  - `node --test tests/memory-cards.test.mjs tests/book-cards.test.mjs`
  - `npm run check`
  - `node tests/book-cards-browser.mjs`（需本机 Chrome）
  - 真实网络验收：准备两个真实账号 JSON（字段 `email`/`password`/`user_id`）后运行 `BOOK_ACCEPTANCE_URL=... BOOK_QA_ACCOUNTS=... node tests/book-cards-real-acceptance.mjs`；**注意每次完整验收需使用两个干净的新账号**（账号已有卡片时首步「空书架」断言会失败；当前 RLS 未授予客户端 DELETE，测试脚本自身不清库）。

## 7. 剩余问题与下一步

1. **PR 合并**：PR #151 已创建并 MERGEABLE，等待审查与按序合并（#141 → #142 → #151）；不要单独合入 main。
2. **生产发布（未执行，等验收通过后用户指令）**：线上 `https://139.196.254.121` 仍为 `20261208-study1`。发布前需备份线上文件（基线见 `docs/handover/app-inventory-20261219.md`），只更新相关静态资源并核对版本参数；不要整站覆盖，不做数据库清空/迁移。
3. **验收站账号回调限制**：验收站 `/api/account-config` 的 `siteUrl` 固定为生产回调 `https://139.196.254.121`（Supabase 允许的回调域名）。**已有真实账号可直接登录验收站**；若在验收站用新邮箱注册或找回密码，验证/重置邮件链接会跳到生产域名 `account.html`，无法回到验收站完成流程。如需完全独立的新账号注册验收，需在 Supabase 允许的回调域名中加入验收站域名后重新部署 `siteUrl`，或直接在生产/本地真实配置环境验收。
4. **验收站为临时沙箱**：由 WorkBuddy「发布为应用」托管（管理入口：设置—数据管理—应用），不是阿里云生产；长期使用需在生产发布后以线上地址替代。
5. **同步刷新提示（基线行为，非本 PR 引入）**：电脑端首次收到远端更新会显示「云端数据已更新，点击刷新」；若另一设备恰在页面重载期间再次写入，重载后会再次出现该提示，需再点一次刷新才收敛。本轮验收已按提示点击至收敛；后续可由基线同步层优化为自动重渲染或拉取后刷新视图缓存。
6. **Android / mobile**：移动端已接入卡片 tab 并构建 0.2.12 APK（见 [app-cards-sync-20261221.md](app-cards-sync-20261221.md)）；安卓手机与 vivo Pad 3 真机、App 内真实登录同步与云更新线上链路仍未验证。
7. **章节扩充与内容审校**：仅完成第 3 章 15 张；其余章节待逐步从 EPUB 提炼并逐批验收；第 3 章已按 EPUB 校对并标注来源，仍建议业务/产品同事人工抽样审校表述。
8. **遗留小项**：统计页错题数按历史有效低分计数（强化后用「记得」不自动清除历史错题计数）；迁移脚本 `scripts/build-netlify-static.py` 已兼容基线的 `same-origin` 状态；验收站暂存构建目录 `.acceptance-build-20261220/` 保留在工作区供复查，未提交。

## 8. 数据安全与回滚

- 未修改数据库表结构，未执行任何清库/覆盖操作；新增卡片使用原有 `card_decks`/`cards`/`card_reviews` 记录与 `id`，旧记录按 `WorkspaceJournal` 合并。
- 真实测试账号与验收数据只写入上述临时测试账号（A/B），不影响真实用户数据；线上未改动。
- 回滚代码：`git revert 0d90352 58c2858 9cd2d8f`（或切回 `4197014`/`59dec90`）；已导入的书籍卡册可在卡组页「删除卡组」或在账号内移除对应记录，其他任务/听力/旧卡片数据不受影响。
- 验收站下线：可通过 WorkBuddy 应用管理删除/下线该临时应用；不影响生产。

## 9. 交付状态

- 已完成：本地功能实现与自动化测试；第 3 章卡片 EPUB 对照修订与来源标注；一键导入示例卡册；独立验收站部署并接入真实账号服务；真实 Supabase 跨端同步与账户隔离 8/8 验收；分支推送（`0d90352`）；PR #151 创建；交接文档更新。
- 未完成：PR 审查/合并、生产发布、安卓手机/vivo Pad 3 真机验收、APK 内真实同步与云更新部署、验收站新邮箱注册回调。App 侧进度见 [app-cards-sync-20261221.md](app-cards-sync-20261221.md)。
- 下一步执行者：先查看 PR #151 与按序合并状态；用户按验收网址验收通过后再安排生产发布；生产发布前重新核对线上备份与版本参数，不覆盖其他工作区修改。
