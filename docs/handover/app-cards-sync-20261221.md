# App 三模块同步与 Android 0.2.12 构建交接

更新时间：2026-12-21（北京时间），2026-12-23 补充下载复核与状态分列。执行者：WorkBuddy。

## 1. 目标与边界

- 目标：把卡片记忆接入移动端/Android App，与任务、英语听力一起作为底部导航三模块；任务、卡片评分、实践作答与网页端共用账号云同步；构建可下载的 Android 0.2.12 安装包并记录验收状态。
- 构建脚本改造：`scripts/build-netlify-static.py` 支持 `--output <目录>`，**目标目录已存在时退出码 2，拒绝删除或覆盖**；保留无参默认构建 `netlify-dist` 以兼容 Netlify 与现有调用。
- 约束：未删除任何现有目录或文件（worktree 内旧 `netlify-dist/`、主工作区 `lambert-ai-os-dashboard` 未提交修改均原样保留）；未覆盖任务/项目/复盘/听力既有数据与模块；未做生产发布（等验收后另行安排）。

## 2. 分支、提交与 PR

- 分支：`feat/web-book-cards-20261219`（worktree：`lambert-books-worktree`）。
- 提交：
  - `b0abfc5` feat(memory): add HTTP status deck with scenario quizzes（分支上继承的既有提交，本轮未改动其内容）
  - `f584e97` feat(app): add mobile cards tab, Android 0.2.12 bundling and safe static builds（本轮代码/测试/脚本）
  - 本交接文档与 APK/下载页更新为紧随其后的文档提交（同分支）
- PR #151：https://github.com/liuchengyin/lambert-ai-os-dashboard/pull/151 （base `codex/memory-study-ui-20261208`，按 #141 → #142 → #151 合并，不要单独合入 main）。
- 说明：`downloads/ACHE-0.2.12.json` 的 `sourceCommit` 指向 APK 构建时的代码提交 `f584e97`；文档/下载页提交在其后。

## 2.1 状态记录（三项独立，不混为已完成）

更新时间：2026-12-23。以下三项各自独立记录，**PR 合并、构建成功、真机通过不得互相代替**：

| 项目 | 当前状态 | 证据 / 说明 |
|---|---|---|
| PR #151 | **OPEN / MERGEABLE，未合并** | https://github.com/liuchengyin/lambert-ai-os-dashboard/pull/151 ；base `codex/memory-study-ui-20261208`，head `feat/web-book-cards-20261219`；按 #141 → #142 → #151 合并，不代表已合并或已发布。 |
| 构建成功（Android 0.2.12） | **已完成（2026-12-21 构建，2026-12-23 下载复核）** | Gradle `assembleDebug` 成功、`lintDebug` 0 error、APK 稳定签名与完整 SHA-256 校验通过；代码提交 `f584e97`，APK/下载页/文档提交 `2f92085`；未重复构建。 |
| 真机通过（安卓手机 / vivo Pad 3） | **未验证，等待用户真机验收** | 尚无真机安装与操作结果；需把 `downloads/ACHE-0.2.12.apk` 安装到安卓手机与 vivo Pad 3 后逐项核对，发现问题再针对修复。 |

- 当前阶段：暂停重复构建，等待手机与 vivo Pad 3 真机验收；只有真机结果返回后才把「真机通过」更新为已完成（或记录问题并修复）。

## 3. 构建方式

### 3.1 网页静态构建（独立输出目录）

```bash
cd "/Users/liu/Documents/ChatGPT/工作台OS项目/lambert-books-worktree"
python3 scripts/build-netlify-static.py --output "../.web-build-YYYYMMDD/netlify-dist"
```

- 新输出目录必须不存在；已存在时脚本报 `Output directory already exists; refusing to delete or overwrite` 并退出码 2。
- 不传 `--output` 时仍写默认 `netlify-dist`，`netlify.toml` 的 `publish = "netlify-dist"` 不变。
- 调用方已检查并适配：
  - `deploy/aliyun/deploy.sh`：每次构建写入 `$deploy_dir/builds/$stamp/static`，不再覆盖旧构建；
  - `tests/netlify-static.test.py`：改用 `TemporaryDirectory` 独立目录并验证「已存在即拒绝」；
  - `scripts/audit-netlify-assets.py`：接受目录参数，默认 `netlify-dist`；
  - `tests/netlify-function-bundle.mjs`、`deploy/server.mjs` 继续读默认或指定目录。
- 本沙箱已知限制：WorkBuddy 沙箱会静默跳过 `shutil.copy2` 复制 `shared-sync/vendor`、`brand/links`、`vendor/pdfjs` 的部分文件，脚本可能无 traceback 退出。此时用 `rsync -a` 从 worktree 补齐这三个目录到输出目录，再运行 `python3 scripts/audit-netlify-assets.py <输出目录>`，并补写 `mirror-assets.json`。
- 本轮结果：`.web-build-20261221-v4/netlify-dist`（188 文件约 14 MB），`audit-netlify-assets.py` → `checked 277 missing []`；含 `mobile/cards.js`、`memory-cards-ui.mjs`、`vendor/ts-fsrs-5.4.1/index.mjs` 等。该目录位于工作区、未提交。

### 3.2 网页云更新包

```bash
python3 scripts/build-web-update.py --output /tmp/lambert-webupdate-check-YYYYMMDD
```

- 包内新增 `book-cards/*.json`、`vendor/ts-fsrs-5.4.1/**`、`memory-cards-ui.mjs`、`memory-cards-core.mjs`、`memory-cards.css` 及 `mobile/cards.js`、`mobile/cards.css`。
- 本轮测试包：54 文件、214158 字节，sha256 `45caf905…`，`minNativeVersion=17`、`protocol=1`。
- **注意**：`CloudUpdater.ORIGIN` 仍为 `https://lambert-ai-os-dashboard.vercel.app`，仓库内没有部署 `mobile/updates/`；云更新链路仅本地模拟验证，尚未上线。

### 3.3 Android APK 构建

- 本机工具链目录（工作区下，未提交）：`.android-toolchain-20261221/`（Gradle 8.9、Android cmdline-tools、`platforms;android-35`、`build-tools;35.0.0`、`platform-tools/adb`）；Gradle 缓存 `.gradle-home-20261221/`；JDK 17：`/opt/homebrew/opt/openjdk@17`。
- 固定发布签名备份：`~/.local/share/ache-android-signing/release.p12` 与同目录 `store-password`（口令不入库、不写入文档；alias `ache-release`）。
- 构建命令（不要把口令写进仓库或日志）：

```bash
cd "/Users/liu/Documents/ChatGPT/工作台OS项目/lambert-books-worktree"
export JAVA_HOME=/opt/homebrew/opt/openjdk@17
export ANDROID_HOME="$PWD/../.android-toolchain-20261221/sdk"
export GRADLE_USER_HOME="$PWD/../.gradle-home-20261221"
export ANDROID_SIGNING_KEYSTORE="$HOME/.local/share/ache-android-signing/release.p12"
export ANDROID_SIGNING_STORE_PASSWORD="$(cat "$HOME/.local/share/ache-android-signing/store-password")"
export ANDROID_SIGNING_KEY_ALIAS=ache-release
python3 scripts/bundle-android.py
../.android-toolchain-20261221/gradle-8.9/bin/gradle -p android --no-daemon :app:assembleDebug :app:lintDebug -PstableSigning
```

- 产物：`android/app/build/outputs/apk/debug/app-debug.apk`，复制为 `downloads/ACHE-0.2.12.apk`，并生成 `.sha256` 与 `.json`。
- 必须同时设置三个签名环境变量与 `-PstableSigning`，否则脚本会拒绝使用 trial keystore 生成替代密钥。
- 打包脚本 `scripts/bundle-android.py` 将 `mobile/`、`shared-sync/`、`memory-cards-ui.mjs`、`memory-cards-core.mjs`、`memory-cards.css`、`book-cards/*.json`、`vendor/ts-fsrs-5.4.1/**` 复制进 `android/app/src/main/assets`（该目录被 gitignore，不入库）。
- 本次构建耗时 2 分 18 秒，`BUILD SUCCESSFUL`，51 tasks executed。

## 4. 本轮修改文件

| 文件 | 变更摘要 |
|---|---|
| `mobile/cards.js`、`mobile/cards.css` | 移动端卡片页入口：懒加载 `memory-cards-ui.mjs`，单实例挂载/隐藏；`mountMemoryCards()` 返回值兼容；学习页隐藏底部导航，返回卡组恢复。 |
| `mobile/app.js`、`mobile/index.html`、`mobile/compact-compose.js` | 底部导航新增「卡片」；渲染切换前隐藏音频/卡片；引入卡片样式与脚本；补充卡片图标路径。 |
| `memory-cards-ui.mjs` | `mountMemoryCards(root)` 返回 `{show, hide, active}` 生命周期接口；挂起时键盘/观察器/离开钩子不触发；`hide()` 时 flush 实践作答。 |
| `scripts/bundle-android.py` | 打包卡片、书籍卡册、FSRS 依赖到 assets。 |
| `scripts/build-web-update.py` | 云更新 zip 包含卡片/书籍/FSRS 资源。 |
| `MainActivity.java` | 本地资源白名单新增 `/assets/memory-cards-*`、`/assets/book-cards/`、`/assets/vendor/ts-fsrs-5.4.1/`。 |
| `CloudUpdater.java` | 云更新包缺文件时 `asset(path)` 返回 `null`，回退打包 assets（兼容旧版云更新包）。 |
| `BundleStore.java` | zip 路径白名单支持卡片/卡册/FSRS；必需文件增加 `mobile/cards.js`、`memory-cards-ui.mjs`、`memory-cards-core.mjs`、`memory-cards.css`。 |
| `android/app/build.gradle` | `versionCode 23`、`versionName '0.2.12'`（`applicationId app.lambert.tasks`，stable signing）。 |
| `.github/workflows/android-stable-release.yml` | 产物名改为 `ACHE-0.2.12.apk` / artifact `ACHE-stable-0.2.12`；签名摘要校验仍为 `3ccdfb85…`。 |
| `scripts/build-netlify-static.py`、`tests/netlify-static.test.py`、`deploy/aliyun/deploy.sh` | 支持独立输出目录、存在即拒绝覆盖；默认 `netlify-dist` 兼容；部署脚本使用时间戳构建目录。 |
| `tests/mobile-cards.mjs`、`tests/mobile-cloud-update.mjs`、`scripts/codex/check.mjs`、`tests/android/BundleStoreTest.java` | 移动端三模块回归、云更新包模拟测试、BundleStore 测试与测试清单。 |
| `downloads/ACHE-0.2.12.apk`、`.sha256`、`.json`、`download.html` | 新安装包、校验与元数据；下载页顶部切换到 0.2.12，0.2.9 保留在历史版本。 |

未改动：任务/项目/复盘/英语听力业务源码、数据库迁移、生产配置；未提交 `netlify-dist/`、`node_modules/`、`.android-toolchain-20261221/`、`.gradle-home-20261221/`、`vendor/pdfjs/`。

## 5. 验收状态（区分网页部署与安卓 APP）

### 5.1 网页部署验收

- **卡片网页版（验收站，真实 Supabase）**：`https://lambert-cards-acceptance.app.workbuddy.host/?sharecode=NCO7SII5XV`；`tests/book-cards-real-acceptance.mjs` **8/8 PASS**（2026-12-21，详见 `book-cards-20261219.md`）。该验收站是上一轮部署，**不包含本轮移动端 `/mobile/` 的卡片 tab**。
- **阿里云生产**：未发布，线上仍为 `20261208-study1` 旧版；本轮未上传任何文件到生产。
- **移动网页 `/mobile/` 新卡片 tab**：仅在本地 dev-server（390px/820px）验证，**尚未部署到验收站或线上**。

### 5.2 安卓 APP 验收

- **APK**：`downloads/ACHE-0.2.12.apk`（仓库内；线上 `https://139.196.254.121/download.html` 未发布更新）。
  - **实际下载链接（2026-12-23 已实测下载并校验）**：
    - GitHub 下载页（浏览器打开后点 Download raw file）：https://github.com/liuchengyin/lambert-ai-os-dashboard/blob/2f92085/downloads/ACHE-0.2.12.apk
    - 直接下载：https://github.com/liuchengyin/lambert-ai-os-dashboard/raw/2f92085/downloads/ACHE-0.2.12.apk （302 跳转 `raw.githubusercontent.com`；本机沙箱访问 `raw.githubusercontent.com` 返回 502，若网络同样受限可用下方 API 方式）
    - GitHub API 原始文件下载（本机沙箱实测可用，3901938 字节）：
      ```bash
      curl -fL -H "Accept: application/vnd.github.raw" \
        -o ACHE-0.2.12.apk \
        "https://api.github.com/repos/liuchengyin/lambert-ai-os-dashboard/contents/downloads/ACHE-0.2.12.apk?ref=2f92085"
      ```
    - 校验：从远端实际下载到 `/tmp/ACHE-0.2.12-verify.apk`（3901938 字节），完整 SHA-256 与本地构建产物 `android/app/build/outputs/apk/debug/app-debug.apk`、仓库 `downloads/ACHE-0.2.12.apk`、`downloads/ACHE-0.2.12.sha256` **逐字节一致**：`439471eb7fb9589a7b1c4668cc72b171986a97dbdd148e37dc1bb9d3d82141cf`。
  - 版本：`versionName 0.2.12` / `versionCode 23`；`applicationId app.lambert.tasks`；label `ACHE`；minSdk 26 / targetSdk 35。
  - 大小：3901938 字节（约 3.9 MB）；sha256 `439471eb7fb9589a7b1c4668cc72b171986a97dbdd148e37dc1bb9d3d82141cf`。
  - 签名与覆盖升级核对（2026-12-23）：
    - `apksigner verify` 通过（v2 签名）；签名者 DN `CN=ACHE Android Release`，证书 SHA-256 `3ccdfb85321f921a08a18ab54f3b0c9ca760a300a53a034afceab9e2bc88a87b`，与发布工作流校验值及旧版 `ACHE-0.2.9.apk` 完全相同。
    - 旧版 `downloads/ACHE-0.2.9.apk`：`package app.lambert.tasks`、`versionCode 20`、同一证书 `3ccdfb85…`、label `ACHE`。新版为同一 `applicationId`、同一签名证书、`versionCode 23`（高于 0.2.9 的 20 与 0.2.11 的 22），满足 Android 覆盖安装条件，**可直接覆盖安装，无需卸载、不清除应用数据**。
    - 0.2.11 等历史正式版由同一发布工作流（要求证书摘要 `3ccdfb85…`）稳定签名构建，具有同一包名与更高版本约束；若设备上安装的是 trial 包 `app.lambert.tasks.trial` 或音频预览包（不同 `applicationId`），属于独立应用，不在此覆盖升级路径内。安装前建议仍保留旧版数据备份。
  - 权限：INTERNET、READ/WRITE_CALENDAR、FOREGROUND_SERVICE、FOREGROUND_SERVICE_MEDIA_PLAYBACK、WAKE_LOCK、ACCESS_NETWORK_STATE，无新增敏感权限。
  - 包内资源：已核对 `assets/mobile/cards.js`、`assets/mobile/cards.css`、`assets/memory-cards-ui.mjs`、`assets/book-cards/data-pm-notes-ch03.json`、`assets/vendor/ts-fsrs-5.4.1/index.mjs` 均在 APK 中。
- **构建/静态检查**：`assembleDebug` 成功；`lintDebug` 0 error、4 条既有 warning（`SetJavaScriptEnabled`、`DataExtractionRules`、`UnusedResources`、`UsableSpace`）；`BundleStoreTest` 通过（校验 hash、暂存激活、失败启动回滚、中断启动、降级拒绝、不安全 ZIP 路径、不完整包拒绝、数据保留）。
- **本地自动化**：
  - `node tests/mobile-cards.mjs` → **8/8 PASS**（底部五入口；任务新增；音频库就绪；卡片一键导入第3章 15 张；实践作答自动保存并在切换 tab 后保留；学习页评分写入且隐藏底栏、可返回卡组；820px 无横向溢出；无 pageerror）。
  - `node tests/book-cards-browser.mjs` → 22 步 PASS；`node --test tests/memory-cards.test.mjs tests/book-cards.test.mjs` → 11/11；`npm run check` → 8/8。
  - `node tests/mobile-cloud-update.mjs` → 通过（用 `build-web-update.py` 生成的真实 zip 模拟 `appassets.androidplatform.net` 启动、更新状态 UI、localStorage 保留）。
- **Android 手机真机**：**未验证**（本机无连接设备；未安装/启动 APK 到真机）。
- **vivo Pad 3 真机**：**未验证**。
- **App 内云更新实际下载**：**未验证**（未部署 `mobile/updates/latest.json` 与 zip 到 `CloudUpdater.ORIGIN`，仅本地 mock）。
- **App 内登录 Supabase 真实跨端**：**未验证**（本轮 Web 真实跨端验收在浏览器完成；APK 内 WebView 登录与同步未上真机实测）。

### 5.3 证据等级

- 已实测：Gradle 稳定签名构建、lint、BundleStore 单测、本机 Chrome 下的移动端页面/云更新模拟/书籍卡册浏览器测试、上一轮真实 Supabase 网页跨端验收（8/8）。
- 未实测：安卓手机、vivo Pad 3 真机运行；APK 内真实账号登录与数据同步；App 云更新线上链路；生产域名发布。

## 6. 剩余问题与下一步

1. **真机验收阻塞**：本机无 USB/无线 ADB 设备。需把 `downloads/ACHE-0.2.12.apk` 安装到安卓手机与 vivo Pad 3，逐项核对：覆盖安装保留旧数据、底部五个 tab、卡片一键导入/学习/评分/实践作答、任务与听力可用、登录后与网页端同步、断网/恢复。
2. **云更新未部署**：`CloudUpdater` 仍指向 `https://lambert-ai-os-dashboard.vercel.app/mobile/updates/`；需在发布流程中上传 `build-web-update.py` 产物，并保留旧版本回退兼容（本轮已让 `CloudUpdater` 缺文件时回退内置 assets）。
3. **下载页与 APK 未上生产**：`download.html` 与 `downloads/ACHE-0.2.12.*` 已提交仓库；阿里云生产需用户验收后安排发布。
4. **移动网页 `/mobile/` 卡片 tab 未部署**：验收站仍是上一轮静态包；如要在手机浏览器访问新 `mobile/`，需重新部署验收站或生产后核对。
5. **PR 合并**：PR #151 仍按 #141 → #142 → #151 顺序合并；本分支在 `feat/web-book-cards-20261219` 上叠加了 App 提交与 HTTP 卡组提交 `b0abfc5`，合并前需确认该提交是否随本 PR 一起合入预期分支。
6. **云更新包与旧数据**：本轮 `BundleStore` 必需文件增加卡片资源，旧版 0.2.11 等客户端收到含卡片的新包时，必需文件校验可能不通过而回退内置资源；升级 APK 后再使用新版云包更稳妥。
7. **其他章节**：仅第 3 章示例卡册；HTTP 状态码卡组来自 `b0abfc5`（本轮未改动内容），如不属于本次交付范围需与并行工作确认。

## 7. 回滚

- 代码回滚：`git revert f584e97`（App/构建脚本改动）；`b0abfc5` 属既有提交，按需单独处理。
- APK：删除或不再引用 `downloads/ACHE-0.2.12.apk` 并恢复 `download.html` 上一版即可；已安装用户可重新安装 0.2.9（同签名可降级可能被系统拒绝，需先卸载或等待新版修复）。
- 数据：本轮未改数据库结构，未清空任何数据；移动端卡片沿用 `card_decks`/`cards`/`card_reviews`。
- 构建目录：`--output` 指向的新目录可保留复查，不需要删除；不得对已有目录执行覆盖构建。
