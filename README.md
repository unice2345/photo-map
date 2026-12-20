# photo-map

一个基于微信小程序云开发的照片地图应用。用户可以上传带位置的照片，在图库与地图中查看，并通过位置问寻查询指定范围内的照片。

## 功能

- 上传照片：选择图片、获取或选择位置、填写描述并保存到云数据库
- 图库浏览：查看所有用户的照片，支持预览、删除和在地图上查看
- 地图展示：将带位置的照片渲染为 marker，点击后查看照片详情
- 实时通知：监听他人新增照片，并在地图和图库中进行提示
- 新照片标记：他人新增照片显示为“新”，用户浏览该照片后清除标记
- 位置问寻：选择位置和半径范围，查询该范围内的照片，并在地图和图库同步过滤

## 目录结构

```text
photo-map/
├─ AGENTS.md                   AI 与开发者的项目入口
├─ app.js                     全局状态、云数据库、照片监听、位置问寻
├─ app.json                   页面注册、tabBar、位置权限声明
├─ package.json               Node 测试与统一检查命令
├─ config/env.js              云开发环境配置，不提交 Git
├─ cloudfunctions/getOpenId   获取用户 openid 的云函数
├─ pages/upload               上传页面
├─ pages/gallery              图库页面
├─ pages/map                  地图页面与问寻面板
├─ utils                      不依赖 wx API 的纯逻辑
├─ tests                      Node 单元测试
├─ scripts/check.js           JSON 与 JS 语法检查
├─ docs                       项目上下文、决策、验证清单、变更记录
├─ .codebuddy/rules           AI 协作规则
└─ .github                    GitHub 模板与 CI
```

## 快速开始

自动检查需要 Node.js 20 或更高版本，不需要安装第三方依赖。

1. 用微信开发者工具打开项目根目录。
2. 创建 `config/env.js`，填写自己的云开发环境 ID：

```javascript
module.exports = {
  cloudEnv: '你的云环境ID'
}
```

3. 在微信开发者工具中上传并部署云函数 `cloudfunctions/getOpenId`。
4. 在云开发控制台创建 `photos` 集合，并按项目需求设置数据库权限。
5. 确认 `app.json` 中已声明：

```json
"cloud": true,
"requiredPrivateInfos": ["chooseLocation", "getLocation"]
```

6. 编译运行。

## 常用命令

```powershell
npm run check             # JSON、JS 语法和单元测试
npm test                  # 仅运行单元测试
git status
git add .
git commit -m "feat: 功能说明"
git push origin master
```

## 配置与安全

以下文件包含本地或个人配置，不应提交到 GitHub：

```text
config/env.js
project.private.config.json
```

`.gitignore` 已忽略这些文件。不要将云环境 ID、个人项目配置或本地路径写入提交。

## Harness 文档

- `AGENTS.md`：项目入口、验证命令和关键约束
- `docs/PROJECT_CONTEXT.md`：项目上下文与关键流程
- `docs/DECISIONS.md`：关键设计决策
- `docs/VERIFY_CHECKLIST.md`：功能验证清单
- `docs/CHANGELOG.md`：变更记录
- `.codebuddy/rules/PROJECT_RULES.md`：AI 协作规则
- `.github/workflows/check.yml`：GitHub 自动检查
- `.github/PULL_REQUEST_TEMPLATE.md`：PR 模板
- `.github/COMMIT_TEMPLATE.md`：提交信息模板
