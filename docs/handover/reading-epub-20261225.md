# 每日阅读 EPUB 支持

更新时间：2026-12-25（北京时间）。负责执行者：Codex。

## 目标和代码

分支 `fix/web-reading-epub-20261225`，基于 `feat/web-book-cards-20261219` 的 `2f83024`。本次只处理网页版每日阅读；未重建 APK。

- 书架允许 PDF / EPUB，限制仍为 7 本、每本 50 MB。
- EPUB 按 OPF spine 顺序显示正文，支持前后章、章节数字跳转、选择复制文字、全屏与章节进度保存。章节内连续滚动，恢复到章节开头。
- 文件校验通过才写入 IndexedDB。损坏、加密、超大解压内容给出错误，不占书架位置。
- EPUB 文字以允许的结构标签重建；不执行书内脚本，不插入书内 CSS、链接、图片、框架等活动资源。此版本是正文阅读器，未提供图片、复杂排版、目录树和字号控件。
- PDF 继续使用原阅读器；现有书籍 ID、笔记、用户隔离及同步接口不变。进度沿用数据库 page 字段：PDF 为页号，EPUB 为 spine 章节号。远端 EPUB 格式从 object_path 后缀恢复，不加表字段。
- ZIP 依赖 fflate 0.8.2 本地托管，MIT 许可和来源见 vendor/fflate-0.8.2/README.md。

修改文件：reading-bookshelf.mjs、reading-epub.mjs、shared-sync/book-store.mjs、reading-v2.css、reading-v2.js、project-v4.js、index.html、vendor/fflate-0.8.2/、增量迁移、专项测试、阅读 CI 和交接文档。入口缓存版本已更新。

## 实际验证

- 语法检查和 git diff --check 通过。
- tests/reading-epub.mjs：真实 Chromium 专项通过，覆盖导入、章节顺序、脚本/属性剔除、翻章、越界跳转、刷新续读、手机和平板宽度、损坏/加密文件拒绝、格式推断；注入云端边界验证 EPUB MIME/对象路径、上传、第二设备下载及进度恢复。未使用生产用户数据。
- 专项测试显式屏蔽无关物流知识库脚本，原因是基线缺少 wiring 依赖。
- tests/reading-epub-migration.mjs：PGlite 通过，验证保留原 PDF 与进度、允许 EPUB、拒绝其他用户路径、MIME 更新及重复执行。
- 既有 tests/reading-bookshelf.mjs：书架、PDF 翻页/续读、两种模式、移动布局、云同步模拟的行为断言执行到最后；最终无页面错误断言失败，错误来自 logistics-knowledge-v1.js 的 renderWiring 读取缺失 wiring.read。
- 既有 tests/reading-pdf-modes.mjs 同样在最后的页面错误断言失败。在独立、未修改的基线 worktree @ 2f83024 复跑此测试，复现同一错误。本次未修改物流模块，不宣称旧测试整套通过。
- 没有真机、生产云存储或线上验收。

## 发布与接班

本地提交：`36ea7e2`。远端推送被自动审批拒绝：本轮未明确授权向 GitHub 上传工作区代码，且命令关闭了 TLS 校验。没有改用其他工具绕过。该状态已解除，详见下文最新结果。用户随后回复“发”，已明确授权推送和创建 PR。本轮已通过 GitHub 连接器安全同步：远端代码提交 `1955e749f57c83afba6ad987c08ba089ee2c15d1`，PR #152：https://github.com/liuchengyin/lambert-ai-os-dashboard/pull/152 ，目标分支 `feat/web-book-cards-20261219`。未合并、未部署、未执行生产数据库变更。

1. 先核对线上阅读相关文件及版本，保留其他功能。main 不是线上完整版本，禁止整站覆盖。
2. 先执行 `supabase/migrations/20261225040000_reading_epub.sql`：旧数据库 object_path 检查和 lambert-books bucket MIME 都只允许 PDF；不执行时 EPUB 本地可读，上传会失败，本机副本保留。
3. 备份并最小部署上述阅读代码及 vendor/fflate-0.8.2。入口 index.html / project-v4.js 应只整合版本号变动，避免覆盖线上其他功能。
4. 验收原 PDF、EPUB 导入/翻章/续读/笔记，以及真实账号第二设备下载和进度恢复。
5. 数据库迁移为扩展兼容，保留原 PDF。回滚前端前应保留 EPUB 文件与记录，不删数据；旧前端不能阅读 EPUB。
