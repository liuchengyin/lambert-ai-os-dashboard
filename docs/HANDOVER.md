# Lambert OS 开发交接

更新日期：2026-12-19（北京时间）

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

## 任务：App 盘点与完整流程打通（进行中）
- 执行者：WorkBuddy。盘点阶段已完成，见 [app-inventory-20261219.md](handover/app-inventory-20261219.md)。
- 三模块：任务 / 卡片记忆 / 听力（PROJECT-INVENTORY 的 App 改造三个重点）。
- 关键结论：卡片记忆仅网页版（`codex/memory-study-ui-20261208` @ 4197014），未进 Android/mobile；数据存 Supabase；App 静态托管为 vercel/androidplatform，非阿里云。
- 待办：打通登录→导入卡片→学习复习→云端保存→网页看进度；验收旧数据保留/断网恢复/重复同步去重；让 download.html 指向本次版本。

## 后续任务记录模板
任务目标 / 执行者 / 分支与提交 / 当前步骤（进行中或完成） / 修改文件 / 实际测试 / 部署状态 / 阻塞 / 下一步。
