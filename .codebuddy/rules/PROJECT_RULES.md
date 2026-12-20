# photo-map 协作规则

本规则用于约束开发者和 AI 对项目进行稳定、可追溯的修改。

## 开始修改前

1. 先阅读 `AGENTS.md`，确认项目入口、验证命令和关键约束。
2. 阅读 `docs/PROJECT_CONTEXT.md`，确认项目结构、数据流和全局状态。
3. 阅读 `docs/DECISIONS.md`，避免推翻已有设计决策。
4. 执行 `git status`，确认当前工作区状态。
5. 如果用户没有明确要求提交，不要执行 `git commit` 或 `git push`。
6. 如果用户已有未提交改动，只修改与当前任务相关的文件，不要覆盖无关改动。

## 代码边界

- 云数据库和云存储操作统一放在 `app.js`，页面不直接操作数据库。
- 删除照片必须调用 `app.deletePhoto(id)`，不要在页面中直接删除云数据库记录。
- 问寻状态统一通过 `app._inquiryState` 维护，清除时调用 `app.clearInquiryState()`。
- 新照片状态统一通过 `app` 提供的方法访问：
  - `consumeNewPhotoCount()`
  - `isNewPhoto()`
  - `markPhotoAsSeen()`
  - `clearNewPhotoFlags()`
- 不依赖 `wx` API 的位置计算、过滤和排序逻辑放在 `utils/`，并由 `tests/` 覆盖。
- 涉及位置问寻时，必须同时检查：
  - `app.js`
  - `pages/map/map.js`
  - `pages/map/map.wxml`
  - `pages/gallery/gallery.js`
  - `pages/gallery/gallery.wxml`

## 已知约束

- 不要使用 `<map bindtap>` 获取点击坐标；微信 map 组件 `bindtap` 不返回经纬度。
- 位置选择使用 `wx.chooseLocation`。
- 选择查询位置后，不在地图上添加查询中心 marker。
- 重新选择查询位置前，必须先清除 `app._inquiryState`，避免 `onShow` 恢复旧位置。
- 新照片标记只在用户浏览照片后清除，不要在页面切换时清除。
- 问寻面板采用底部半屏设计，不要改回全屏覆盖。
- 默认问寻范围是 `1km`。

## 安全与配置

- 不要提交 `config/env.js`。
- 不要提交 `project.private.config.json`。
- 不要提交 `reference/` 中的本地参考资料。
- 不要把云环境 ID、个人路径、账号信息写入文档或代码注释。
- 不要删除 `.codebuddy` 目录；其中可能包含项目相关数据。
- 需要提交 `.codebuddy/rules/` 中的规则文件时，确认 `.gitignore` 已允许该目录。

## 修改后

1. 运行 `npm run check`，确认 JSON、JavaScript 语法和单元测试全部通过。
2. 如果检查失败，修复代码；不要删除断言、修改测试或功能描述来伪造通过。
3. 按 `docs/VERIFY_CHECKLIST.md` 执行相关手动验证。
4. 将用户可见的功能变化写入 `docs/CHANGELOG.md`。
5. 如果改变或推翻设计决策，追加到 `docs/DECISIONS.md`。
6. 如果修改影响架构或数据流，更新 `docs/PROJECT_CONTEXT.md`。
7. 总结改动范围、验证结果和未验证项。

## 提交规范

提交格式：

```text
<type>: <简短说明>
```

常用类型：

```text
feat: 新功能
fix: 修复问题
refactor: 不改变行为的重构
docs: 文档变更
chore: 工程配置或杂项
```

示例：

```text
feat: 新增位置问寻功能
fix: 修复重新选择问寻位置时旧位置残留的问题
docs: 初始化项目 harness 文档
```
