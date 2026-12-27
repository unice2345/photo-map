# 变更记录

本文档记录项目的重要变更。每次提交前，将本次改动追加到 `Unreleased` 段落。

## Unreleased

### Added

- 位置问寻功能：选择查询位置和半径范围，查询范围内照片
- 问寻结果在地图和图库中同步过滤显示
- 图库问寻横幅、距离 badge 和一键清除入口
- 地图底部半屏问寻面板、范围选择、结果列表
- 项目 harness 文档：项目上下文、设计决策、验证清单、变更记录
- `AGENTS.md` 项目入口和必读文档索引
- `package.json` 与 `npm run check` 统一验证命令
- `utils/geo.js` 位置纯逻辑及 `tests/geo.test.js` 单元测试
- `scripts/check.js` JSON 与 JavaScript 语法检查
- GitHub Actions 自动检查
- GitHub Issue 与 PR 模板
- CodeBuddy 协作规则
- `scripts/check.js` 必备文件检查
- `scripts/check.js` 敏感文件 Git 跟踪检查
- `scripts/check.js` 疑似密钥扫描，错误输出隐藏敏感值原文
- `tests/check.test.js` 检查脚本成功与失败路径测试
- PR 模板「决策披露」章节

### Changed

- 问寻面板由全屏改为底部半屏，保留地图可见区域
- 问寻中心不再显示为地图 marker，仅在面板中展示位置信息
- 重新选择查询位置时，旧的问寻结果会被重置
- 新照片标记不再因页面切换而清除，只在用户浏览照片后清除
- `app.js` 的距离与问寻计算改为委托给 `utils/geo.js`，页面调用方式保持不变

### Fixed

- 修复微信地图 `bindtap` 无法获取点击坐标导致“地图选点”无响应的问题
- 修复重新选择查询位置后仍显示第一次位置信息的问题
- 修复选点返回时 `onShow` 恢复旧问寻状态导致新位置被覆盖的问题

## 2026-12-20

- 初始化 harness 管理结构
