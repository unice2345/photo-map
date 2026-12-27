# photo-map

微信小程序：上传带位置的照片，在图库和地图中查看，并按位置范围问寻照片。

## 修改前必读

按顺序阅读：

1. `docs/PROJECT_CONTEXT.md`：架构、数据流和全局状态
2. `docs/DECISIONS.md`：已确认的设计决策
3. `.codebuddy/rules/PROJECT_RULES.md`：协作边界和已知陷阱

## 验证

修改代码后必须运行：

```powershell
npm run check
```

该命令依次检查：

- Harness 必备文件是否存在
- `config/env.js`、`project.private.config.json` 是否被 Git 跟踪
- Git 候选提交文件中是否包含疑似密钥
- JSON 格式
- JavaScript 语法
- `tests/` 中的单元测试

任何一项失败都必须修复后重新运行；不得通过删除测试、修改功能描述或提交敏感文件来伪造通过。

自动检查通过后，再按 `docs/VERIFY_CHECKLIST.md` 完成相关微信开发者工具冒烟验证。

## 关键约定

- 位置坐标统一使用 `GCJ-02`
- 位置选择使用 `wx.chooseLocation`，不要使用 map 的 `bindtap` 获取坐标
- 问寻中心只在面板显示，不在地图添加 marker
- 重新选择问寻位置前，先调用 `app.clearInquiryState()`
- 新照片标记只在用户浏览照片后清除
- 不提交 `config/env.js` 和 `project.private.config.json`
- 不修改测试或功能描述来伪造通过

## 目录重点

```text
app.js                  全局状态与云开发业务接口
pages/                  上传、图库、地图页面
utils/                  不依赖 wx API 的纯逻辑
tests/                  Node 单元测试
scripts/check.js        JSON 与 JS 语法检查
docs/                   项目上下文、决策、验证和变更记录
```

## 提交

仅在用户明确要求时执行 `git commit` 或 `git push`。提交格式见 `.github/COMMIT_TEMPLATE.md`。
