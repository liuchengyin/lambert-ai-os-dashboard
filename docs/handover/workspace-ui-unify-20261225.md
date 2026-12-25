# 工作台 UI 统一优化 V1（进行中）

更新日期：2026-12-25（北京时间）。执行者：WorkBuddy。

## 背景与目标

按用户《工作台 UI 统一优化方案 V1》执行：参考飞书布局秩序，统一导航、顶部工具栏、字体和操作位置，让任务、记录、图纸成为页面主体。

- 覆盖：今日总览、项目看板、任务中心、每日复盘、每日记录、每日阅读、英语学习、记忆卡片、常用链接、物流 Draw、画 Master。
- 约束：保留现有数据、登录、云同步、编辑器、阅读进度和业务功能；AI 接班工作室继续隐藏；只部署阿里云；基于线上实际版本修改（**不以 main 整体覆盖**）；本轮不改数据库结构、不删数据、不重构业务逻辑。

## 线上基线

- 线上版本来源：`fix/workspace-refresh-20261225` @ `c7fd0d8` 的实际部署（2026-12-25，含 EPUB、隐藏 AI 工作室入口、刷新工作台按钮三个增量部署）。
- 线上 index.html 与分支 index.html 的差异：仅 `memory-cards.css/js` 版本号（线上 `20261208-study1`，分支 `20261221-http1`）。本工作分支基于该分支，未动线上。
- 服务器 /var/www/lambert；本机 SSH 当前 `Permission denied (publickey)`（无法部署，需用户/有权限者协助）。

## 开发分支

- 工作分支：`fix/workspace-ui-unify-20261225`（基于 `origin/fix/workspace-refresh-20261225` @ `c7fd0d8`）。
- 独立 worktree 开发，主工作区未动（保留 `codex/home-deepseek-chat-20261205` 及其他未提交修改）。
- PR：待建（base 选择见下）。

## 已完成（第一阶段：统一外壳）

改动文件：`index.html`、`sprint1-navigation.js`、新增 `workspace-ui-v1.css`。

1. **字体与四档字号**：全站 UI 统一字体栈
   `"PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif`，表单控件继承；
   标题/卡片标题/正文/辅助 = 24/18/14/12px（行高 32/26/22/18）；字重 400/500/600。
2. **颜色与视觉**：浅灰底（#f5f6f8）+ 白色内容卡；取消整页渐变（`workspace-glass-v1` 的 #home 等背景置透明）；取消大面积紫卡与装饰阴影；紫色仅用于主按钮、选中项、链接；圆角统一 8px（卡片内边距 16px）。
3. **侧栏**：宽 224px（浅灰 #f7f7f9），折叠 64px（`s1-sidebar-collapsed`，已有按钮）；保留执行区/成长区/工具区；导航项高 40px、图标 18px、文字 14px、选中浅紫（#f0efff）。
4. **品牌区**：保留 Logo 和 "Lambert AI OS"，删除 "个人工作台 · MVP"。
5. **顶部工具栏**（原 `.s1-date-header`，不新增/不复制节点）：高 56px+，左为当前页面名（新增 `#uiPageTitle`），右为 同步状态、下载 App、登录、刷新工作台；**下载与账号从侧栏底部移除**（复用原元素与事件，`#lambertAccountButton`/`.app-download-entry` 移入工具栏）。
6. **页面标题去重**：`sprint1-navigation.js` 增加"顶部标题跟随 + 隐藏内容区重复大标题"（给重复标题加 `data-ui-hide-title`，CSS 统一隐藏）。已覆盖：今日总览（s1-head h2/eyebrow/p）、项目看板（project-page-head h2）、任务中心（tc-page-head h2 与 PROJECT WORKSPACE eyebrow）、每日复盘（review-toolbar h2 / review-v6 标题块）、每日记录/阅读/英语（h1/h2 探测）。
7. **日期**：`#today` 改为工具栏内日期块，默认不对所有页面显示，仅在 复盘/记录/阅读 显示。
8. **同步状态只显示一次**：`workspaceSyncState`（工具栏中唯一）；隐藏账号模块重复的 `#lambertCloudStatus` 文本。
9. **焦点样式**：主要控件 `focus-visible` 统一 2px 紫描边。

## 验证（本地预览 8790）

- `node --check sprint1-navigation.js` 通过。
- 浏览器实开（Chrome CDP / headless，本地预览 http://127.0.0.1:8790/）：
  - 1440：侧栏 224 浅灰，顶栏左"今日总览"、右同步/下载/登录/刷新；侧栏无下载和账号；无重复标题；无横向溢出。
  - 1440 → 1280 → 768 → 390：`overflow=false`；390 为移动布局（侧栏变顶部条，菜单按钮）。
  - 折叠（点击 s1SidebarToggle）：侧栏 64px，主区 1376px，仅图标。
  - 视图切换：12 个导航项均能进入对应视图，标题跟随正确，ai-studio 归首页（隐藏生效）。
  - 截图：`/tmp/ui-before-1440.png`、`/tmp/ui-after6-1440.png`、`/tmp/view-*.png`、`/tmp/resp-*.png`、`/tmp/collapsed.png`。
- 记忆卡片测试 `node --test tests/memory-cards.test.mjs` 4/4 通过。

## 部署状态

- **未部署**（无 SSH 权限）。需在用户/有权限的接班者执行部署；部署前备份，仅替换本轮改动文件（index.html、sprint1-navigation.js、新增 workspace-ui-v1.css）并核对线上其它文件不覆盖。

## 阻塞

- 本机到阿里云 SSH 认证失败（`Permission denied (publickey)`），本次无法自行部署与线上验收。

## 下一步（第二、三阶段）

- 第二阶段：今日总览、任务中心、每日记录 的布局整理（统计紧凑、操作栏、AI 分析按需展开、每日记录只留一组日期）。
- 第三阶段：项目、阅读、卡片、画图及其余页面样式与操作位置统一。
- 第四阶段：文案清理（口号、英文眉题、长说明）、四档字号/按钮/更多菜单巡查、回归验证与部署回滚说明。

## 未做/待确认

- 部分动态渲染的视图标题（如 memory-cards 的"我的卡组"、english 的 h2）尚未全部纳入去重，待在第二/三阶段核对并补。
- `data-ui-hide-title` 依赖 `sprint1-navigation.js` 的 MutationObserver（class 变化触发）；若某模块在切换视图后异步重绘标题，需检查是否仍有重复标题。
