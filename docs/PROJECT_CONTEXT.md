# 项目上下文

本文档用于帮助开发者或 AI 快速理解 `photo-map` 项目。修改功能前先阅读本文档，修改后根据影响范围更新相关文档。

## 项目目标

提供一个多用户共享的照片地图：用户可以上传带位置的照片，在图库中浏览，在地图上查看分布，并通过指定位置和范围查询附近照片。

## 技术栈

- 微信小程序原生框架：`js` / `wxml` / `wxss` / `json`
- 微信云开发：云数据库、云存储、云函数
- 数据库集合：`photos`
- 云函数：`getOpenId`
- 位置能力：`wx.getLocation`、`wx.chooseLocation`
- 实时能力：`photosCollection.watch()`

## 目录与职责

| 路径 | 职责 |
| --- | --- |
| `AGENTS.md` | AI 与开发者的短入口，索引必读文档、验证命令和关键约束 |
| `app.js` | 云环境初始化、照片 CRUD、图片上传、实时监听、新照片状态、位置问寻状态 |
| `config/env.js` | 云环境 ID，本地文件，不提交 Git |
| `cloudfunctions/getOpenId/index.js` | 返回当前用户 openid |
| `pages/upload` | 选择图片、选择位置、填写描述、调用 `app.savePhotos` |
| `pages/gallery` | 照片列表、问寻过滤、距离展示、预览、删除、跳转地图 |
| `pages/map` | 地图 marker、照片详情面板、问寻面板、结果列表 |
| `utils/geo.js` | 距离计算、范围过滤、距离排序等纯逻辑 |
| `tests/geo.test.js` | 位置纯逻辑单元测试 |
| `scripts/check.js` | 必备文件、敏感文件跟踪、疑似密钥、JSON 与 JavaScript 语法检查 |
| `tests/check.test.js` | 检查脚本成功与失败路径测试 |
| `docs` | harness 文档 |
| `.codebuddy/rules` | AI 协作规则 |
| `.github` | GitHub 协作模板与 CI |

## 数据模型

`photos` 集合中的一条照片记录：

```javascript
{
  _id: string,
  paths: string[],                 // 云存储 fileID 列表
  location: {
    name: string,
    address: string,
    latitude: number,
    longitude: number
  },
  description: string,
  user: {
    nickName: string,
    avatarUrl: string
  },
  creatorOpenid: string,
  createTime: Date,
  likes: number
}
```

查询时前端会临时附加：

```javascript
{
  _distance: string               // 距查询中心的距离，单位 km
}
```

## 全局状态

`app.js` 中的关键状态：

| 字段 | 用途 |
| --- | --- |
| `db` | 云数据库实例 |
| `photosCollection` | `photos` 集合引用 |
| `cloudReady` | 云环境是否可用 |
| `_myOpenid` | 当前用户 openid 缓存 |
| `_photoWatcher` | 实时监听实例 |
| `_newPhotoCount` | 未消费的新照片数量 |
| `_newPhotoIds` | 新照片 ID 集合，用于 marker 高亮 |
| `_onPhotosChanged` | 地图页注册的新照片回调 |
| `_inquiryState` | 位置问寻全局状态 |
| `_pendingMapPhotoId` | 图库跳转地图后待聚焦的照片 ID |

`_inquiryState` 结构：

```javascript
{
  active: true,
  centerLat: number,
  centerLng: number,
  radiusKm: number,
  photoIds: string[]
}
```

## 核心流程

### 上传照片

```text
上传页选择图片
  -> 自动获取当前位置，或手动 chooseLocation
  -> 用户点击保存时请求头像昵称授权
  -> app.savePhotos
  -> app.uploadImages 上传图片到云存储
  -> app.addPhoto 写入 photos 集合
  -> 其他客户端 watch 收到新增通知
```

### 实时通知与新照片标记

```text
app.initPhotoWatcher
  -> 获取 openid
  -> photosCollection.watch
  -> 只处理 dataType === 'add'
  -> 排除 creatorOpenid === 当前用户
  -> 新照片 ID 写入 _newPhotoIds
  -> 新照片数量写入 _newPhotoCount
  -> 调用页面注册的 _onPhotosChanged
```

页面行为：

- 地图页：`onShow` 注册 `_onPhotosChanged` 并消费通知数量
- 图库页：`onShow` 消费通知数量并显示 toast
- 用户浏览照片：地图点击 marker 或图库点击预览时调用 `app.markPhotoAsSeen`
- 切换页面：不清除 `new` 标记，只有浏览该照片后才清除

### 位置问寻

```text
地图页点击问寻按钮
  -> 底部问寻面板打开
  -> 点击选择查询位置，调用 wx.chooseLocation
  -> 面板显示地名、地址、坐标
  -> 选择半径
  -> app.queryPhotosByLocation
  -> 按 Haversine 距离过滤并排序
  -> 写入 app._inquiryState
  -> 地图与图库按 photoIds 过滤显示
```

问寻半径选项：

```text
500m / 1km / 2km / 5km / 10km
```

默认半径为 `1km`。

## 纯逻辑与自动验证

`utils/geo.js` 不依赖 `wx` API，负责：

- `getDistance()`：Haversine 距离计算
- `hasValidLocation()`：照片位置有效性判断
- `filterPhotosByLocation()`：范围过滤
- `sortPhotosByDistance()`：按距离排序
- `attachDistance()`：附加展示用距离字段

`app.js` 保留原有业务方法签名，内部委托给 `utils/geo.js`，因此页面调用方式不变。

自动验证入口：

```powershell
npm run check
```

执行顺序：

```text
scripts/check.js
  -> 检查 Harness 必备文件
  -> 检查敏感文件是否被 Git 跟踪
  -> 扫描 Git 候选提交文件中的疑似密钥
  -> 检查项目 JSON 格式
  -> 检查项目 JavaScript 语法
node --test tests/
  -> 执行位置纯逻辑和检查脚本单元测试
```

疑似密钥扫描范围是 Git 已跟踪文件，以及未跟踪但未被 `.gitignore` 忽略的文件。被忽略的本地文件不参与内容扫描，但 `config/env.js` 和 `project.private.config.json` 一旦被 Git 跟踪就会直接失败。

扫描日志只输出文件路径、行号和规则名称，不输出匹配到的敏感值原文。

自动检查不替代微信开发者工具中的地图、授权、云数据库和页面交互验证。

## 关键实现约束

### 地图选点

不要使用 `<map bindtap>` 获取点击坐标。微信小程序 map 组件的 `bindtap` 不提供经纬度，稳定方案是使用 `wx.chooseLocation`。

### 问寻中心展示

选择查询位置后，不在地图上添加查询中心 marker。位置信息只展示在问寻面板中，包括：

- 地名
- 地址
- 经纬度

### 重新选择位置

重新调用 `wx.chooseLocation` 前，必须先清除 `app._inquiryState`。原因是 `wx.chooseLocation` 返回时 `onShow` 可能先于 success 回调执行，旧状态会覆盖新选择的位置。

### 问寻状态共享

地图页与图库页都读取 `app._inquiryState`。任何清除问寻的操作都应调用 `app.clearInquiryState()`，不要直接赋值为 `null`。

### 删除权限

删除照片必须经过 `app.deletePhoto(id)`，由该方法校验 `creatorOpenid` 与当前用户 openid。页面不要直接调用云数据库删除。

## 修改影响矩阵

| 修改类型 | 必须检查 |
| --- | --- |
| 检查脚本 | `scripts/check.js`、`tests/check.test.js`、`AGENTS.md`、相关 `docs/` |
| 位置计算 | `utils/geo.js`、`tests/geo.test.js`、`app.js` |
| 位置问寻 | `app.js`、`pages/map`、`pages/gallery` |
| 新照片通知 | `app.js`、`pages/map`、`pages/gallery` |
| 地图 marker | `pages/map/map.js`、`pages/map/map.wxml` |
| 图库列表 | `pages/gallery/gallery.js`、`pages/gallery/gallery.wxml` |
| 上传数据格式 | `pages/upload`、`app.js`、`docs/PROJECT_CONTEXT.md` |
| 云环境配置 | `config/env.js`、微信开发者工具、云开发控制台 |

## 常用命令

```powershell
npm run check
npm test
git status
git add .
git commit -m "feat: 功能说明"
git push origin main
```

自动检查和手动验证方式见 `docs/VERIFY_CHECKLIST.md`。
