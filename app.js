const envConfig = require('./config/env')

App({
  onLaunch() {
    // 初始化云开发环境
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力')
      return
    }

    wx.cloud.init({
      env: envConfig.cloudEnv,
      traceUser: true
    })

    this.db = wx.cloud.database()
    this.photosCollection = this.db.collection('photos')

    // 校验云环境是否可连通
    this.checkCloudReady()

    // 启动新照片实时监听
    this.initPhotoWatcher()
  },

  // 检查云环境连通性
  async checkCloudReady() {
    try {
      await this.photosCollection.count()
      console.log('✅ 云环境 + photos集合 已就绪')
      this.cloudReady = true
    } catch (e) {
      // 集合不存在：自动创建
      if (e.errCode === -502005 || (e.errMsg && e.errMsg.includes('not exist'))) {
        console.log('⏳ photos 集合不存在，尝试自动创建...')
        try {
          await this.db.createCollection('photos')
          console.log('✅ photos 集合已自动创建！编译后可正常使用')
          console.log('📌 记得去云开发控制台→数据库→photos→权限设置，设为自定义规则')
          this.cloudReady = true
        } catch (createErr) {
          console.warn('⚠️ 自动创建失败:', createErr.errMsg || createErr)
          console.warn('📌 请手动在云开发控制台创建 photos 集合')
          this.cloudReady = true  // 云环境本身是通的
        }
      } else {
        console.warn('⚠️ 云环境异常:', e.errMsg || e)
        this.cloudReady = false
      }
    }
  },

  // ---------- 新照片实时监听 ----------

  // 初始化照片监听器（启动后自动获取 openid，排除自己的上传）
  async initPhotoWatcher() {
    // 提前初始化，防止 isNewPhoto / clearNewPhotoFlags 在 undefined 上操作
    this._newPhotoCount = 0
    this._newPhotoIds = new Set()

    try {
      await this.getMyOpenid()
      if (!this._myOpenid) {
        console.warn('👂 新照片通知: 无法获取 openid，功能暂不可用')
        return
      }
      this._photoWatcher = this.photosCollection.watch({
        onChange: (snapshot) => {
          console.log('👂 watch onChange 触发, docChanges:', snapshot.docChanges.length)
          const myId = this._myOpenid
          const adds = snapshot.docChanges.filter(c => {
            if (c.dataType !== 'add') return false
            if (!c.doc || !c.doc.creatorOpenid) {
              // 云数据库 watch 下 doc 可能不完整，无法判断创建者时保守处理（跳过）
              console.warn('👂 新增文档缺少 creatorOpenid，无法过滤:', c.docId)
              return false
            }
            return c.doc.creatorOpenid !== myId
          })
          if (adds.length > 0) {
            adds.forEach(c => {
              const id = c.doc._id || c.docId
              if (id) {
                this._newPhotoIds.add(id)
              }
            })
            this._newPhotoCount += adds.length
            console.log('👂 新增他人照片:', adds.length, '总计:', this._newPhotoCount, 'ids:', [...this._newPhotoIds])
            if (this._onPhotosChanged) {
              this._onPhotosChanged(adds.length)  // 传本次新增数量，而非累计
            }
          }
        },
        onError: (err) => {
          console.error('👂 照片监听出错:', err)
        }
      })
      console.log('👂 新照片监听已启动')
    } catch (err) {
      console.warn('👂 新照片监听启动失败:', err)
    }
  },

  // 消费新照片计数（页面显示通知后调用，避免重复提示）
  consumeNewPhotoCount() {
    const count = this._newPhotoCount || 0
    this._newPhotoCount = 0
    return count
  },

  // 检查某张照片是否为新照片（消费后仍保留 ID，供 marker 渲染使用）
  isNewPhoto(photoId) {
    return this._newPhotoIds && this._newPhotoIds.has(photoId)
  },

  // 清空新照片标记（用户切换页面后清除高亮）
  clearNewPhotoFlags() {
    if (this._newPhotoIds) {
      this._newPhotoIds.clear()
    }
  },

  // 标记某张照片已浏览（仅清除这一张的 new 标记）
  markPhotoAsSeen(photoId) {
    if (this._newPhotoIds && this._newPhotoIds.has(photoId)) {
      this._newPhotoIds.delete(photoId)
      return true  // 确实清除了
    }
    return false
  },

  // 同步获取缓存的用户信息（不弹窗请求）
  getUserInfo() {
    const cached = wx.getStorageSync('userInfo')
    if (cached) return cached
    // 无缓存时返回匿名
    return { nickName: '匿名用户', avatarUrl: '' }
  },

  // 获取当前用户的 openid（自动缓存，复用云函数调用结果）
  async getMyOpenid() {
    if (this._myOpenid) return this._myOpenid
    try {
      const res = await wx.cloud.callFunction({ name: 'getOpenId' })
      this._myOpenid = res.result.openid
      return this._myOpenid
    } catch (err) {
      console.error('获取 openid 失败:', err)
      return null
    }
  },

  // 请求用户授权获取头像昵称（必须在用户点击事件中调用）
  requestUserProfile(callback) {
    const cached = wx.getStorageSync('userInfo')
    // 匿名缓存不算有效缓存，需要重新授权
    if (cached && cached.nickName !== '匿名用户') {
      callback && callback(cached)
      return
    }
    wx.getUserProfile({
      desc: '用于显示您的头像和昵称',
      success: (res) => {
        wx.setStorageSync('userInfo', res.userInfo)
        callback && callback(res.userInfo)
      },
      fail: () => {
        // 不缓存匿名数据，下次点击保存时可重新授权
        callback && callback({ nickName: '匿名用户', avatarUrl: '' })
      }
    })
  },

  // 从云数据库获取所有照片（多用户共享）
  async getPhotos() {
    try {
      const MAX_LIMIT = 20
      const countResult = await this.photosCollection.count()
      const total = countResult.total
      if (total === 0) return []

      const batchTimes = Math.ceil(total / MAX_LIMIT)
      const tasks = []
      for (let i = 0; i < batchTimes; i++) {
        tasks.push(
          this.photosCollection
            .skip(i * MAX_LIMIT)
            .limit(MAX_LIMIT)
            .orderBy('createTime', 'desc')
            .get()
        )
      }
      const results = await Promise.all(tasks)
      return results.reduce((acc, cur) => acc.concat(cur.data), [])
    } catch (err) {
      console.error('获取照片失败:', err)
      wx.showToast({ title: '加载失败，请重试', icon: 'none' })
      return []
    }
  },

  // ---------- 位置问寻 ----------

  // 计算两坐标距离（Haversine公式，返回公里数）
  getDistance(lat1, lon1, lat2, lon2) {
    const R = 6371
    const dLat = (lat2 - lat1) * Math.PI / 180
    const dLon = (lon2 - lon1) * Math.PI / 180
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) ** 2
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  },

  // 按位置范围查询照片，结果存入全局状态供图库/地图共享
  async queryPhotosByLocation(centerLat, centerLng, radiusKm) {
    const allPhotos = await this.getPhotos()
    const results = allPhotos.filter(p => {
      if (!p.location || !p.location.latitude) return false
      const dist = this.getDistance(centerLat, centerLng, p.location.latitude, p.location.longitude)
      return dist <= radiusKm
    })
    results.sort((a, b) => {
      const da = this.getDistance(centerLat, centerLng, a.location.latitude, a.location.longitude)
      const db = this.getDistance(centerLat, centerLng, b.location.latitude, b.location.longitude)
      return da - db
    })
    results.forEach(p => {
      p._distance = this.getDistance(centerLat, centerLng, p.location.latitude, p.location.longitude).toFixed(2)
    })

    this._inquiryState = {
      active: true,
      centerLat, centerLng, radiusKm,
      photoIds: results.map(p => p._id)
    }
    return results
  },

  // 清除问询状态
  clearInquiryState() {
    this._inquiryState = null
  },

  // 添加照片到云数据库
  async addPhoto(photo) {
    try {
      const userInfo = this.getUserInfo()
      const openid = await this.getMyOpenid()
      // 剔除 _id / _openid 等云数据库保留字段，避免 add 操作冲突
      const { _id, _openid, ...cleanPhoto } = photo || {}
      const data = {
        ...cleanPhoto,
        user: {
          nickName: userInfo.nickName,
          avatarUrl: userInfo.avatarUrl
        },
        creatorOpenid: openid,     // 记录创建者，用于删除时的所有权校验
        createTime: this.db.serverDate(),
        likes: 0
      }
      const result = await this.photosCollection.add({ data })
      // serverDate() 由服务端写入真实时间；此处返回本地近似时间供前端即时展示
      return { ...data, _id: result._id, createTime: new Date() }
    } catch (err) {
      console.error('添加照片失败:', err)
      wx.showToast({ title: '保存失败，请重试', icon: 'none' })
      return null
    }
  },

  // ---------- 业务层接口（页面应只调用这些） ----------

  // 保存一组照片：上传文件 → 写入数据库（页面无需关心底层是云还是本地）
  async savePhotos({ imageList, location, description }) {
    if (!imageList || imageList.length === 0) return null

    // 1. 上传图片文件到云存储
    const cloudFileIds = await this.uploadImages(imageList)
    if (cloudFileIds.length === 0) return null

    // 2. 将元信息写入云数据库
    return this.addPhoto({
      paths: cloudFileIds,
      location,
      description
    })
  },

  // 删除照片（仅允许删除自己上传的）
  async deletePhoto(id) {
    try {
      // 1. 先读取照片信息，核对所有权
      const { data: photo } = await this.photosCollection.doc(id).get()
      const myOpenid = await this.getMyOpenid()

      // 无法获取当前用户 openid → 拒绝
      if (!myOpenid) {
        wx.showToast({ title: '获取用户信息失败，请重试', icon: 'none' })
        return false
      }
      // 无法确认创建者（旧数据无 creatorOpenid）→ 拒绝
      if (!photo.creatorOpenid) {
        wx.showToast({ title: '该照片无创建者信息，无法删除', icon: 'none' })
        return false
      }
      // openid 不匹配 → 拒绝
      if (photo.creatorOpenid !== myOpenid) {
        wx.showToast({ title: '仅可删除自己上传的照片', icon: 'none' })
        return false
      }

      // 2. 所有权验证通过，执行删除
      await this.photosCollection.doc(id).remove()
      return true
    } catch (err) {
      console.error('删除照片失败:', err)
      const errMsg = err.errMsg || err.message || ''
      if (errMsg.includes('not found') || errMsg.includes('not exist')) {
        wx.showToast({ title: '该照片已不存在', icon: 'none' })
      } else {
        wx.showToast({ title: '删除失败，请重试', icon: 'none' })
      }
      return false
    }
  },

  // 上传图片到云存储（带重试），返回 cloud fileID 数组
  async uploadImages(tempFilePaths, retryCount = 0) {
    const MAX_RETRY = 2
    const tasks = tempFilePaths.map((filePath, index) => {
      const cloudPath = `photos/${Date.now()}_${index}_${Math.random().toString(36).slice(2)}.jpg`
      return wx.cloud.uploadFile({ cloudPath, filePath })
    })
    try {
      const results = await Promise.all(tasks)
      console.log('上传成功, fileIDs:', results.map(r => r.fileID))
      return results.map(r => r.fileID)
    } catch (err) {
      console.error(`上传失败 (第${retryCount + 1}次):`, err.errMsg || err)

      // 如果是权限问题，不重试
      if (err.errMsg && err.errMsg.includes('permission')) {
        wx.showToast({ title: '云存储权限不足，请在云开发控制台设置', icon: 'none' })
        return []
      }

      if (retryCount < MAX_RETRY) {
        console.log(`1秒后重试...`)
        await new Promise(r => setTimeout(r, 1000))
        return this.uploadImages(tempFilePaths, retryCount + 1)
      }

      wx.showToast({ title: '上传超时，请检查网络', icon: 'none' })
      return []
    }
  }
})
