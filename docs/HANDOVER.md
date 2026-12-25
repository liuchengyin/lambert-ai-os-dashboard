# Lambert OS 开发交接

更新日期：2026-12-21（北京时间）

## 项目地图与接班
- 项目、代码分支、服务器/数据库位置与 WorkBuddy 接班步骤见 [PROJECT-INVENTORY.md](PROJECT-INVENTORY.md)。
- 2026-12-19 已核对 GitHub 与公开账号配置；当前 main 不是线上全部功能合集。服务器运行态路径、Mac 工作区、操作教程源码仍待有权限的接班者补齐。
- 本轮仅更新交接文档，不部署业务、不迁移数据库；下述鸿图任务状态保持原记录。

## 当前任务：鸿图权限数据发布补齐
- 执行者：Codex；下一执行者可为 WorkBuddy。
- 目标：补齐线上权限查询页备用快照，保存平台角色编号与鸿图原始 role_id 对照，保留现有数据。
- 边界：27 个鸿图角色均有效，ID CSV-633～CSV-659，303 条菜单关系；其他631个角色不变，不扩大权限删除范围。
- 代码提交：a982b8c0ed57c655b5fa81cc242fb5e7a44fb315。
- PR：https://github.com/liuchengyin/lambert-ai-os-dashboard/pull/145 。已合并到 codex/remove-role-common-links-20261211，合并提交 dcff407be1dccda916a1adf29dbdc8ab6b11d07e；不是 main。
- 变更文件（在上述分支）：role-menu-finder.html、role-menu-data.json、docs/huge-role-id-map.json、docs/huge-release-20261219.md。

## 已验证
- 页面模块 node --check 通过。
- 数据脚本校验：658个角色ID唯一；27个鸿图角色全部有效；303条关系与交接数据一致；14条目标关系无残留；内置备用快照与JSON一致；其他631个角色保持不变。
- 生产浏览器验收已完成（WorkBuddy，2026-12-19）：正常加载与云端 JSON 404 两种场景下，均能查到 27 个有效鸿图角色、151 条菜单项 / 27 条角色记录、303 条关系，其他系统不变。详见 docs/handover/huge-fallback-deploy-20261219.md。

## 部署状态与阻塞
- 阿里云目标：https://139.196.254.121/role-menu-finder.html 。
- 最近读取线上 JSON 的 revision：csv-20261211+huge-20261218-v2，updatedAt：2026-12-18T09:40:00Z。
- 备用快照补丁已由 WorkBuddy 部署（2026-12-19 12:30）：只替换 role-menu-finder.html（215046 字节，含内置快照），role-menu-data.json 保持不变（云端数据与分支版逐字段一致，未覆盖）。
- 部署备份：role-menu-finder.html.bak-20261219-123008、role-menu-data.json.bak-20261219-123008（/var/www/lambert/）。
- 部署依据提交：dcff407（PR#145 合并提交，含 a982b8c）。无需重启服务、未改数据库、未改服务器认证。

## 接班下一步
1. ~~读取权限页面分支及部署说明，核对最新提交和实际线上文件~~（已完成）。
2. ~~备份线上 HTML 与 JSON~~（已完成，见备份路径）。
3. ~~只部署核对后的 HTML~~（已完成，仅替换 HTML，未覆盖云端数据）。
4. ~~验证正常加载和云端 JSON 加载失败两种情况~~（已完成，两种场景均通过）。
5. 待办：若后续鸿图源数据新增角色/菜单，需先更新 role-menu-data.json 再重新生成内置快照，不能复用旧包；ID 对照见 docs/huge-role-id-map.json。

## 任务：App 三模块同步与 Android 0.2.12（构建成功；真机未验收；PR 未合并）
- 执行者：WorkBuddy。**三项状态独立记录（2026-12-23）**：① PR #151 = OPEN/MERGEABLE，**未合并**；② Android 0.2.12 **构建成功**（Gradle 稳定签名 + lint + 下载哈希/签名复核）；③ 安卓手机与 vivo Pad 3 **真机通过 = 未验证**，等待用户真机验收，发现问题再针对修复。**不把构建成功等同于真机通过或已合并/发布**；暂不重复构建。
- 详见 [app-cards-sync-20261221.md](handover/app-cards-sync-20261221.md)。
- APK 下载：https://github.com/liuchengyin/lambert-ai-os-dashboard/blob/2f92085/downloads/ACHE-0.2.12.apk （直接下载 `.../raw/2f92085/downloads/ACHE-0.2.12.apk`；沙箱内 `raw.githubusercontent.com` 502 时可用 GitHub API raw，见交接文档）。实测下载文件 3901938 字节，完整 SHA-256 `439471eb7fb9589a7b1c4668cc72b171986a97dbdd148e37dc1bb9d3d82141cf` 与构建产物/仓库 `.sha256` 完全一致。
- 签名覆盖升级：新版 `app.lambert.tasks`、`versionCode 23`、证书 `3ccdfb85…` 与旧版 0.2.9（versionCode 20）完全相同；旧版 0.2.11 也由同一稳定证书构建。满足同包名+同签名+高版本，可直接覆盖安装，无需卸载、不清数据（trial/音频预览包为不同 applicationId，不适用）。
- 三模块：任务 / 卡片记忆 / 英语听力。移动端 `mobile/` 底部新增「卡片」入口（懒加载 `memory-cards-ui.mjs`，支持一键导入第3章、学习评分、实践作答与切换保留）；任务与听力原功能保留。`memory-cards-ui.mjs` 增加 `{show,hide,active}` 生命周期。
- APK：**ACHE 0.2.12（versionCode 23）**，仓库 `downloads/ACHE-0.2.12.apk`（3901938 字节，sha256 `439471eb…`，证书 `3ccdfb85…`，label `ACHE`，`app.lambert.tasks`）；`download.html` 已指向 0.2.12；**线上 `https://139.196.254.121/download.html` 未发布**。
- 构建：`python3 scripts/bundle-android.py` + `gradle -p android --no-daemon :app:assembleDebug :app:lintDebug -PstableSigning`（本机工具链 `.android-toolchain-20261221/`，JDK 17，固定签名备份 `~/.local/share/ache-android-signing/`，口令不入库）；`assembleDebug` 成功、lint 0 error/4 既有 warning、`BundleStoreTest` 通过。
- 静态构建脚本：`scripts/build-netlify-static.py --output <新目录>` 支持独立输出，**目录已存在退出码 2 不删除不覆盖**；默认 `netlify-dist` 兼容 Netlify；`deploy/aliyun/deploy.sh` 改用 `$deploy_dir/builds/$stamp/static`。
- 移动端测试：`node tests/mobile-cards.mjs` 8/8 PASS、`tests/mobile-cloud-update.mjs` 通过（云更新包模拟，包内含卡片资源）；`tests/book-cards-browser.mjs` 22 步 PASS、`node --test tests/memory-cards.test.mjs tests/book-cards.test.mjs` 11/11、`npm run check` 8/8；独立目录构建审计 `checked 277 missing []`（188 文件）。
- 验收边界：**网页部署验收**＝卡片验收站真实 Supabase 8/8（上一轮，不含本轮移动端卡片 tab）+ 阿里云线上仍为旧版未发布；**安卓 APP 验收**＝仅构建/lint/单测/本地浏览器与云更新模拟，**安卓手机与 vivo Pad 3 真机均未验证**，APK 内真实登录同步与 App 云更新线上链路未验证。
- 提交：`f584e97`（App 与构建脚本，PR #151 分支）；分支 HEAD 还包含既有提交 `b0abfc5`（HTTP 状态码卡组）。
- 下一步：用户验收后可安排生产发布；真机安装 `downloads/ACHE-0.2.12.apk` 验证；部署云更新 zip 到 `https://lambert-ai-os-dashboard.vercel.app/mobile/updates/`。

## 任务：书籍学习卡册（《写给数据产品经理新人的工作笔记》第3章）
- 执行者：WorkBuddy。状态：**网页端开发、真实跨端验收与 PR 已完成；Android 移动端已接入并构建 0.2.12 APK（真机未验证）；未合并、未发布生产**。
- 详见 [book-cards-20261219.md](handover/book-cards-20261219.md)。
- PR：https://github.com/liuchengyin/lambert-ai-os-dashboard/pull/151 （OPEN/MERGEABLE，base `codex/memory-study-ui-20261208`，head `feat/web-book-cards-20261219`）。依赖与合并顺序：PR #141 `feat/web-ai-handover-v1` ← `codex/memory-cards-v1` → PR #142 `codex/memory-study-ui-20261208` → 本 PR #151；按 #141 → #142 → #151 合并，不要单独合入 main。
- 分支：`feat/web-book-cards-20261219`（worktree `lambert-books-worktree`，起点 `4197014`，合入 main 的 `59dec90`）；提交 `9cd2d8f` 功能、`58c2858` 交接、`0d90352` 一键导入与来源标注修订。
- 验收网址（独立临时沙箱，非生产）：https://lambert-cards-acceptance.app.workbuddy.host/?sharecode=NCO7SII5XV ，`/api/account-config` 已接入真实 Supabase 项目 `igfnaixnglgoftxmfnhk`；登录后空书架/书架/导入页均有「一键导入第3章示例卡册」，点击即可写入自己账户。
- 范围：`memory-cards-core.mjs`、`memory-cards-ui.mjs`、`memory-cards.css`、`shared-sync/account-ui.mjs`、`index.html`、`memory-cards.js`、`book-cards/data-pm-notes-ch03.json`、`scripts/build-netlify-static.py`、`scripts/netlify-public-root.json`、`tests/book-cards*.mjs`；App 侧改动（`mobile/cards.*`、`android/`、`download.html`、`downloads/ACHE-0.2.12.*`）见 [app-cards-sync-20261221.md](handover/app-cards-sync-20261221.md)。未清空旧数据。
- 卡片内容：第 3 章 15 张（理解卡 6、判断卡 5、实践卡 4）已按 EPUB 原文逐卡核对；`explanation` 标注「书中观点整理」，`example` 标注「【自编练习·非书中原文】」，`source` 标注 3.x 小节编号与标题。
- 实际测试：Node 11/11、`npm run check` 8/8、浏览器自动化 22 步 PASS；**真实网络跨端验收 8/8 PASS**（真实 Supabase，两个真实注册账号 A/B；电脑 1440px 导入→评分→手机 390px 读到卡册/进度→手机实践作答与完成→电脑刷新读到作答/完成/进度 13%→账号 B 隔离且不覆盖账号 A→无运行时错误）。
- 剩余问题/下一步：①按序合并 PR；②用户验收通过后再安排生产发布（线上仍为 `20261208-study1`）；③验收站 `siteUrl` 固定生产回调，新邮箱注册/找回密码跳转生产域名，已有账号可直接登录；④桌面刷新遇另一设备并发写入时基线「云端数据已更新，点击刷新」可能需再点一次；⑤Android 已构建 0.2.12 APK，但安卓手机/vivo Pad 3 真机验收未做，见 [app-cards-sync-20261221.md](handover/app-cards-sync-20261221.md)；⑥其余章节待扩充与人工校对。

## 后续任务记录模板
任务目标 / 执行者 / 分支与提交 / 当前步骤（进行中或完成） / 修改文件 / 实际测试 / 部署状态 / 阻塞 / 下一步。

## EPUB 阅读支持（2026-12-25，Codex，阿里云已部署）
- 分支：fix/web-reading-epub-20261225，基于 feat/web-book-cards-20261219 @ 2f83024。
- 范围：书架导入、EPUB 正文章节阅读、章节进度、云存储兼容；保留 PDF 和笔记。
- 已实现 EPUB 导入、正文阅读、章节进度和云存储兼容；Chromium 专项与 PGlite 增量迁移测试通过。旧 PDF 回归脚本末尾被基线已有物流模块错误阻断，原分支复现。2026-12-25 13:38 阿里云最小部署完成，Supabase EPUB 迁移完成；原书保留，线上已有 file_ready=true 的 EPUB。
- 本地代码提交 36ea7e2；此前远端推送被自动审批拒绝；用户随后回复“发”明确授权上传。本轮已通过 GitHub 连接器推送，远端代码提交 1955e749f57c83afba6ad987c08ba089ee2c15d1；PR #152：https://github.com/liuchengyin/lambert-ai-os-dashboard/pull/152 ，目标 feat/web-book-cards-20261219。PR 未合并；阿里云独立最小部署已完成，来源 bf4acd042d6b285a2409acb468b65e2033fb6019。
- 详细结果见 docs/handover/reading-epub-20261225.md。

## 隐藏 AI 接班工作室入口（2026-12-25，已部署）
- 用户要求隐藏截图标注的侧栏入口。只在 index.html 加入具名样式 lambert-hide-ai-studio-nav，隐藏侧栏 data-v=ai-studio 按钮；保留工作室代码、服务及全部数据。
- 线上 /var/www/lambert/index.html 原位补丁，未整站覆盖。备份 /home/admin/lambert-deploy/backups/hide-ai-studio-20261225T083144Z/index.html。命令 t-sh0774vr736ojr4 首次补丁成功；随后增强 CSS 选择器优先级的命令 t-sh0774vuxnfrh1c 执行成功。
- 浏览器实际打开首页，其他菜单保留，AI 接班工作室入口不可见、不占布局位置；DOM 检查 hidden=true、patchPresent=true。旧直达链接仍保留，本任务不关闭服务。
- 恢复：移除 index.html 内 id=lambert-hide-ai-studio-nav 的 style 标签即可。无需清空或迁移数据库。仅阿里云发布。

## 刷新工作台按钮（2026-12-25，阿里云已部署）
- 用户要求增加刷新按钮，解决旧 AI 工作室地址与旧页面显示。工作分支 fix/workspace-refresh-20261225。
- 范围：顶部按钮，先同步已保存数据再重载；编辑中窗口/未保存阅读笔记/同步失败/冲突时阻止刷新；旧 ai-studio 视图回首页。仅阿里云增量部署，不清数据。

- 实际发布：2026-12-25 16:40 起，命令 t-sh0774wjd4hrcow 成功；备份 /home/admin/lambert-deploy/backups/workspace-refresh-20261225T084032Z。只替换 workspace-refresh.js、原位修改 index.html 及 sprint1-navigation.js，保留其他线上差异。
- 线上账号模块缺少 syncNow，已兼容其现有 prepareCloudAction 同步接口；不修改账号模块和数据库，异常时不刷新。入口资源版本 workspace-refresh.js?v=20261225-refresh2，导航版本 20261225-refresh1。
- 旧根地址 ?view=ai-studio 现在回首页，导航不再恢复已隐藏的 ai-studio 视图。
- Node VM 功能测试通过：同步/本地模式刷新、等待同步、离线/错误/冲突阻断、未保存阅读笔记和打开的窗口保护、账号切换保护、旧接口兼容、旧视图归首页。Playwright 测试脚本已提供，但本轮工作区浏览器运行依赖不可用，没有将其记为通过。
- 真实用户浏览器验收：用带 _refresh 的新链接加载到按钮；实际点击后先同步，再导航到新的 _refresh 时间戳地址，按钮恢复可用，状态为空，线上工作室侧栏隐藏仍生效。已部署仅阿里云，未改 Vercel/Netlify。

## 任务：工作台 UI 统一优化 V1（进行中）
- 执行者：WorkBuddy。分支 `fix/workspace-ui-unify-20261225`（基于线上基线 `fix/workspace-refresh-20261225` @ c7fd0d8）。
- 第一阶段（统一外壳）本地完成、未部署（SSH 不可用）。见 [workspace-ui-unify-20261225.md](handover/workspace-ui-unify-20261225.md)。
- 改动：index.html、sprint1-navigation.js、新增 workspace-ui-v1.css。
- 约束：只部署阿里云、不以 main 覆盖、不改库/不删数据/不改业务逻辑。
