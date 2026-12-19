# Lambert OS App 盘点与完整流程打通交接

更新时间：2026-12-19（北京时间）。执行者：WorkBuddy（盘点阶段）。

## 1. 三个模块盘点

依据 PROJECT-INVENTORY「任务/卡片/听力是用户当前 App 改造的三个重点」，三者情况如下。

| 模块 | 代码位置（相对仓库根） | 分支 / 证据 | 可用性 |
|---|---|---|---|
| 任务管理 | `mobile/app.js`、`task-model.js`、`task-actions.js`、`task-swipe.*`、`task-details.*`、`filter-swipe.js`、`project-board.*`、`project-stats.js` | main 有基础代码 | 线上可用（网页 `/` 与 App 内） |
| 卡片记忆 | `memory-cards.js`、`memory-cards-core.mjs`、`memory-cards-ui.mjs`、`memory-cards.css`、`tests/memory-cards.test.mjs` | `codex/memory-study-ui-20261208` @ `4197014`（基于 `codex/memory-cards-v1` @ `11de037`） | **仅网页版**（`https://139.196.254.121/?view=memory-cards`），**尚未进入 Android/mobile** |
| 听力学习 | `mobile/audio.js`、`mobile/audio.css`、`english-audio-v2.js`、`shared-sync/audio-store.mjs` | main 已有；另有 `feat/ache-listening-layout` | 部分可用，新 App 改造完整交付状态未核验 |

- 卡片记忆的 PR 均为 DRAFT 未合并：PR #141（记忆卡片 V1，FSRS 复习+账号同步）、PR #142（学习页沉浸式 UI）。
- 卡片记忆**不在 main、不在当前工作区分支**，只在上述功能分支；当前工作区 `codex/home-deepseek-chat-20261205` 无 `memory-cards*` 文件。

## 2. 开发基线（卡片记忆）

- 最新最全基线：`codex/memory-study-ui-20261208` @ `4197014`。
- 层级：`af3b750`（FSRS 卡片 + 账号同步）→ `11de037`（阿里云上线记录）→ `762d30c`（学习页布局与控件）→ `4197014`（阿里云 study UI 验证记录）。
- 线上已部署该基线：`index.html` 引用 `memory-cards.css?v=20261208-study1`、`memory-cards.js?v=20261208-study1`，入口 `?view=memory-cards` 返回 200，四个静态资源均 200。
- 回滚备份：`/home/admin/lambert-deploy/backups/memory-study-ui-20261208-762d30c`、`memory-cards-v1-20261207-af3b750`。

## 3. 数据存储

- 账号与业务云数据库：Supabase 项目 `igfnaixnglgoftxmfnhk`，`https://igfnaixnglgoftxmfnhk.supabase.co`（线上 `/api/account-config` 返回 `configured:true`）。
- 表：`public.lambert_items`（`user_id, kind, item_id, payload, version, deleted_at, updated_at`）。
- 卡片相关 kind：`card_decks`、`cards`、`card_reviews`；迁移 `supabase/migrations/202612060001_memory_cards.sql` 为加法式，`card_reviews` 不可变插入（`immutable_card_review` 约束），不清理原数据。
- 同步机制：`shared-sync/`，账号沿用 `WorkspaceJournal` 的本地队列、墓碑、待上传队列与删除标记；同一账号跨设备以 mutation（`lambert_apply_mutation`）幂等合并。
- 学习页 UI 会话数据（本轮连续学习起点）存 `sessionStorage`，按账号键隔离，**不写云端**；云端卡组与复习事件仍由原同步系统维护。

## 4. 安装包生成与下载入口

- Android 为原生 WebView 壳：`android/app/src/main/java/app/lambert/tasks/`（`MainActivity.java`、`CloudUpdater.java`、`AudioBridge.java`、`CalendarSyncManager.java`、`FilePicker.java`、`BundleStore.java` 等）。
- 打包：`scripts/bundle-android.py` 把 `mobile/`（除 sw.js/manifest）与 `shared-sync/`（除 tooling）复制进 `android/app/src/main/assets`，并注入 `lambert-page-release`。
- Gradle：`android/app/build.gradle`，`compileSdk 35`、`minSdk 26`、`versionCode 22`、`versionName 0.2.11`；稳定签名需 `ANDROID_SIGNING_KEYSTORE / STORE_PASSWORD / KEY_ALIAS` 环境变量，缺省则用 trial keystore（`applicationId app.lambert.tasks.trial`）。
- 历史安装包：`downloads/`（最新 `Lambert-0.2.8.apk`、`ACHE-0.2.9.apk` 等）；下载入口 `download.html`。
- **App 服务器指向与网页不同**：`MainActivity.HOST = appassets.androidplatform.net`，`CloudUpdater.ORIGIN = https://lambert-ai-os-dashboard.vercel.app`。即 App 的静态资源与云更新来自 vercel/androidplatform，**不是阿里云 `139.196.254.121`**。打通"网页查看同一进度"依赖的是 Supabase 账号数据，而非网页静态托管位置。

## 5. 完整流程打通目标（待执行）

登录 → 导入少量卡片 → 学习与错题复习 → 云端保存 → 网页查看同一进度。

- 现状：线上卡片记忆可用（网页端），但「原账号跨设备同步、断网补传、无 VPN 手机网络、真实数据导入导出」均未实测（见两张卡片交接文档的"待核验"）。
- 卡片记忆尚未进入 Android App：`mobile/` 与 `android/` 无 `memory-cards` 引用，App 打开的是 `/assets/mobile/index.html`（任务/复盘/听力），不含卡片。若要在 App 内完成该流程，需先把卡片模块接入 `mobile/`，再打包进 App assets。

## 6. 验收与交付（待执行）

- 检查旧数据保留、断网后恢复同步、重复同步不产生重复记录（依赖 `lambert_apply_mutation` 幂等 + mutation_id 去重）。
- 让工作台下载入口（`download.html`）指向本次版本。

## 7. 尚未核验 / 阻塞

- 卡片记忆是否要进 Android App（当前仅网页版）——这是"完整流程"能否在 App 内闭环的关键决策点。
- App 静态托管（vercel/androidplatform）与阿里云的差异未在本次改动范围内，未动任何部署。
- 服务器 release 目录、systemd WorkingDirectory、操作教程源码路径等 PROJECT-INVENTORY 全局待办仍未核验。

## 8. 本轮约束遵守

- fetch origin 后再读 origin/main 交接文档；main 不是线上完整版本（卡片在功能分支）；保留当前工作区未提交改动，用独立 worktree（`/tmp/lambert-app-handover`）产出本文档，未污染主工作区。
