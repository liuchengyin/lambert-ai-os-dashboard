# 项目盘点与 WorkBuddy 接班入口

更新时间：2026-12-19（北京时间）。此文档是接手地图，不代替实时核验。

## 1. 范围：一个主仓库，七条功能线

仓库：https://github.com/liuchengyin/lambert-ai-os-dashboard

| 功能线 | 已核对代码位置（相对仓库根目录） | 分支/证据与状态 |
|---|---|---|
| OS 主工作台与 Android App：任务、项目、复盘、账号同步 | index.html、mobile/app.js、mobile/、android/、shared-sync/、api/、lib/ | main 有基础代码；阿里云部署代码在 codex/home-deepseek-live-20261205 等后续分支。新 App 改造完整交付状态未核验 |
| 卡片记忆笔记 | memory-cards.js、memory-cards-core.mjs、memory-cards-ui.mjs、memory-cards.css | codex/memory-study-ui-20261208，4197014；基于 codex/memory-cards-v1，11de037。docs/memory-study-ui-handoff.md 记载已发布 UI，但跨设备验收仍待补 |
| 听力学习 | mobile/audio.js、mobile/audio.css、english-audio-v2.js、shared-sync/audio-store.mjs | main 已有；另有 feat/ache-listening-layout。不能把旧功能存在当作新 App 改造完成 |
| AI 接班工作室 | studio/、ai-room.*、deploy/server.mjs | codex/home-deepseek-live-20261205，6e42151。用户此前确认 DeepSeek 接通；本轮未调用模型、未验证 GLM 或自动接班 |
| 角色菜单权限平台（含鸿图） | role-menu-finder.html、role-menu-data.json、docs/huge-role-id-map.json | codex/remove-role-common-links-20261211，dcff407；PR145 已合并到此分支，非 main。备用快照补丁部署状态见 HANDOVER |
| 操作教程/帮助平台 | 线上 /operation-guide.html | 本轮 HTTP200，仅证明返回内容；当前 main 与已查功能分支未定位该源码。WorkBuddy 必须补齐实际源码路径、分支与部署版本 |
| 物流 Draw / Master 图谱 | logistics-drawio-bridge.js、logistics-drawio-model.js、logistics-master-v1.js 等 | main 存在，属于既有模块；本轮未做功能验收 |

七条是按功能工作流划分，不是七套独立仓库；任务/卡片/听力是用户当前 App 改造的三个重点。

## 2. 代码、服务器与数据库

| 项目 | 位置 | 证据等级 |
|---|---|---|
| 代码托管 | GitHub 上述仓库；盘点时 main 为 c70cc4eb689cf938af2234ca3f74d2e7a9ee4f0e | GitHub API 实读 |
| 当前 Codex 执行目录 | /workspace/scratch/14ef37bdf019 | 实际 pwd；这是本次云端工作区，不是用户 Mac 目录，也不是线上部署目录 |
| 用户 Mac 仓库目录 | 待 WorkBuddy 用 git rev-parse --show-toplevel 确认 | 不能猜成某个 Documents 目录 |
| 阿里云入口 | https://139.196.254.121/ | 本轮公开接口可读；未获得 SSH 身份 |
| 网页发布根目录 | /var/www/lambert | deploy/aliyun/deploy.sh 与卡片部署交接一致；本轮未登录服务器核验 |
| 服务器发布源代码 | /home/admin/lambert-deploy/releases/<版本> | 部署文档约定；当前实际版本目录待确认 |
| 网页 API 配置 | /home/admin/lambert-deploy/config/runtime.env | 部署文档约定；仅记录位置，禁止打印内容 |
| 工作室服务/源码 | lambert-studio.service；/opt/lambert-studio-app | studio/lambert-studio.service 模板，实际 unit 可能覆盖路径，待核验 |
| 工作室开发仓库 | /opt/lambert-studio-repo | 配置模板 STUDIO_REPO_DIR，待核验 |
| 工作室配置 | /etc/lambert-studio/runtime.env | systemd 模板；禁止将值写进交接 |
| 工作室任务、步骤、聊天记录 | SQLite：默认 /var/lib/lambert-studio/studio.sqlite | store.mjs + server.mjs +配置模板；实际位置是 STUDIO_STATE_DIR/studio.sqlite，待运行态核验 |
| 工作台账号及业务云数据库 | Supabase 项目 igfnaixnglgoftxmfnhk，https://igfnaixnglgoftxmfnhk.supabase.co | 本轮公开 /api/account-config 返回 configured:true 和此主机；没有读取用户数据或验证写入 |
| 数据库结构代码 | supabase/migrations/；同步客户端 shared-sync/ | main 实读；不代表所有线上迁移已执行 |
| 权限平台导入快照 | role-menu-data.json；HTML 内置备用快照 | 文件数据，不是鸿图源系统数据库；源系统数据库地址未提供 |
| 发布备份 | /home/admin/lambert-deploy/backups/<时间或任务> | 部署脚本约定；每次部署必须记录实际路径 |

本轮公开 HTTP 检查使用了跳过证书校验的只读请求，未携带账号或令牌。因此不能声称 HTTPS 证书有效、登录可用或手机无需 VPN 同步通过。WorkBuddy 应独立验证正常 TLS；不要在带凭据的请求中照搬此方式。

## 3. 当前最重要的交接风险

- main 尚不是阿里云全部新功能的合集：main 树没有 studio/、memory-cards.*、role-menu-finder.html；相关代码在不同功能分支。
- 不允许直接把 main 整站覆盖到阿里云；先记录线上资源对应提交，再按当前任务做最小变更。
- 不允许直接合并所有历史分支。按依赖关系处理 PR、冲突及针对性测试。
- 阿里云托管网页/API，不代表业务数据库在阿里云；目前可见账号配置仍为 Supabase。
- 本文的模板目录与历史部署记录不能冒充本轮服务器实测。
- 原 AGENTS.md 中 Netlify/Vercel 主发布描述属于历史架构；本项目当前用户明确以阿里云为主要目标，不自动向旧站发布。

## 4. WorkBuddy 如何接班

1. 读取 main 最新 AGENTS.md、docs/HANDOVER.md 和本文；再读具体功能分支交接。
2. 确认本地根目录、git status、当前分支/HEAD、远端变化。保留未提交修改；同一任务同一分支只有一个执行者。切换执行者时在交接写明负责人。
3. 确认 GitHub 读写、服务器登录权限和工作目录；只报告是否可用，不打印私钥、环境变量或令牌。若服务器不可访问，先完成本地开发与 PR，不能宣称发布完成。
4. 接班前先核对已有 diff、提交和线上文件，确认上一步是否完成，避免重复修改/提交/部署。
5. 开始长步骤前把目标、步骤和当前状态写进 docs/HANDOVER.md；关键步骤后补结果。多任务分别使用 docs/handover/<任务>.md，并由入口链接。
6. 按变更运行必要检查：开发工具 npm run check；同步相关 npm run test:data；移动交互 npm run test:mobile；卡片运行对应 tests/memory-cards.test.mjs。以当前分支脚本为准，不无条件跑全部历史测试。
7. 提交 PR。合并只说明进入了哪一分支；阿里云部署前备份并核对当前版本。发布后独立验证页面、登录及相关同步，记录回滚路径。
8. 原生产数据、账号隔离、稳定 ID、删除标记和待上传队列必须保留。禁止通过清空数据、重建账号、覆盖整库来“修复”。
9. WorkBuddy 是具备开发工具的执行端，不等于某个聊天 API。它接班不消耗 GPT 对话额度，但使用自己的额度及授权。它不会自动继承 ChatGPT 会话、SSH 身份或服务端密钥。
10. 当前实现是共享仓库与文档的人工交接；未建立“GPT 额度耗尽自动唤醒 WorkBuddy”的自动调度，不能宣称自动接班验收通过。

## 5. 接班第一条指令

> 接手 Lambert OS：先读 main 的 AGENTS.md、docs/HANDOVER.md、docs/PROJECT-INVENTORY.md，核对真实分支和未提交修改；保留其他人的工作。先补齐本机仓库路径、阿里云实际发布目录/提交和数据库配置来源（不输出密钥）。main 不是当前线上完整版本，禁止直接整站覆盖。继续 HANDOVER 中未完成的任务，完成针对性测试、PR 和已获授权的发布，每个关键步骤更新交接；分别报告已提交、已合并、已部署、已验收。

## 6. 本轮检查与尚未完成

已做：GitHub 分支/树/源码/交接读取；执行目录核对；公开 account-config、operation-guide、role-menu-finder、mobile HTTP 请求。未做：服务器 Shell 登录、数据库写入、真实手机同步、GLM 调用、WorkBuddy 实际启动接管。

下一执行者补齐：Mac 仓库绝对路径；服务器当前 release、systemd WorkingDirectory/ExecStart（只记录非敏感路径）、Nginx root；SQLite实际路径；操作教程源码归档；各上线模块提交清单。更新此文档的待确认项，不反复让用户查技术细节。
