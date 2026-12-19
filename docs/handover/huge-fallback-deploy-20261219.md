# 鸿图备用快照补丁部署交接

- 任务目标：补齐线上权限查询页（role-menu-finder.html）的内置备用快照，保存平台角色编号（CSV-633～CSV-659）与鸿图原始 role_id 的对照，保留现有数据。
- 执行者：WorkBuddy（接手自 Codex）。
- 分支与提交：部署依据 `codex/remove-role-common-links-20261211` @ `dcff407`（PR#145 合并提交，含 `a982b8c`）。
- 当前步骤：完成（已部署 + 已验收）。
- 修改文件（本轮部署）：仅 `role-menu-finder.html`（215046 字节，含 `#embedded-data` 内置快照）。`role-menu-data.json` 未改动（线上与分支版逐字段一致）。

## 执行过程
1. 读 main 的 AGENTS.md、docs/HANDOVER.md、docs/PROJECT-INVENTORY.md；确认 `git remote -v` 为 liuchengyin/lambert-ai-os-dashboard，执行 `git fetch origin`，origin/main 更新至 01afb47。
2. 核对本机与服务器实际版本：本地工作区在 `codex/home-deepseek-chat-20261205`（7 个未合并提交 + 一批未提交改动，均保留未动）；服务器 `/var/www/lambert` 下 index.html(12-08)、links.html(11-28)、role-menu-finder.html(12-18 202902 字节)、role-menu-data.json(12-18)、knowledge-links.js(11-20)。systemd `lambert-api.service` active，/healthz 返回 ok。
3. 对比线上 role-menu-data.json 与分支版：revision 一致（csv-20261211+huge-20261218-v2）、updatedAt 一致、658 角色内容完全一致 → 确认云端数据无他人改动，可安全只替换 HTML。
4. 校验分支版 HTML 内置快照：658 角色（广目471/增长90/多闻46/其他24/鸿图27），27 个鸿图全有效，303 条关系。
5. 用独立 worktree（/tmp/lambert-huge-fallback @ dcff407、/tmp/lambert-handover-update @ origin/main）开发与改文档，未污染当前工作区。
6. 备份线上文件 → 上传分支版 HTML → 仅替换 role-menu-finder.html。

## 实际测试
- 语法：内联 script node --check 通过。
- 生产浏览器（真实 Chrome CDP）：
  - 正常加载：系统下拉含「鸿图」；鸿图菜单查角色 151 条、角色查菜单 27 条。
  - 云端 JSON 404（本地隔离服务只放 HTML、不放 role-menu-data.json）：页面仍查到 151 菜单 / 27 角色，证明内置备用快照兜底生效。
- 数据：658 角色 ID 唯一；鸿图 27 有效、303 关系；其他 631 角色不变。

## 部署状态
- 已部署到 https://139.196.254.121/role-menu-finder.html（215046 字节）。
- role-menu-data.json 保持不变（166849 字节）。
- 备份：/var/www/lambert/role-menu-finder.html.bak-20261219-123008、role-menu-data.json.bak-20261219-123008。
- 未重启服务、未改数据库、未改服务器认证。

## 阻塞
- 无。已全部完成。

## 下一步
- 若鸿图源数据后续新增/变更角色或菜单：先更新 role-menu-data.json，再重新生成 HTML 内置快照，不能复用旧包；ID 对照见 docs/huge-role-id-map.json（平台 ID ↔ 鸿图 sourceRoleId 一对一，只作维护，不作授权凭证）。
- 剩余全局待办（见 PROJECT-INVENTORY）：操作教程 /operation-guide.html 源码路径待定位；服务器 release 目录与 systemd WorkingDirectory 待核验；跨设备手机同步、断网补传等仍待真实验收。
