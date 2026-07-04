// 图库页面
const app = getApp()

Page({
  data: {
    photos: [],
    inquiryMode: false,
    inquiryRadius: 0,
    inquiryCount: 0
  },

  onShow() {
    this.loadPhotos()
    this.showNewPhotoNotice()
  },

  // 显示新照片通知
  showNewPhotoNotice() {
    const count = app.consumeNewPhotoCount()
    if (count > 0) {
      wx.showToast({ title: `${count} 张新照片`, icon: 'none', duration: 2000 })
    }
  },

  // 加载照片列表（问寻模式下仅显示范围内的图片）
  async loadPhotos() {
    wx.showLoading({ title: '加载中...' })
    let photos = await app.getPhotos()
    wx.hideLoading()

    // 问寻模式过滤
    let inquiryMode = false
    let inquiryRadius = 0
    if (app._inquiryState && app._inquiryState.active) {
      const inquiryIds = new Set(app._inquiryState.photoIds)
      photos = photos.filter(p => inquiryIds.has(p._id))
      // 附加距离信息
      const state = app._inquiryState
      photos.forEach(p => {
        if (state.centerLat !== undefined && p.location && p.location.latitude) {
          p._distance = app.getDistance(state.centerLat, state.centerLng, p.location.latitude, p.location.longitude).toFixed(2)
        }
      })
      photos.sort((a, b) => parseFloat(a._distance) - parseFloat(b._distance))
      inquiryMode = true
      inquiryRadius = app._inquiryState.radiusKm
    }

    // 格式化时间显示
    photos.forEach(p => {
      if (p.createTime && typeof p.createTime.toLocaleString === 'function') {
        p._displayTime = p.createTime.toLocaleString()
      } else if (p.createTime) {
        p._displayTime = new Date(p.createTime).toLocaleString()
      } else {
        p._displayTime = '未知时间'
      }
    })

    this.setData({
      photos,
      inquiryMode,
      inquiryRadius,
      inquiryCount: photos.length
    })
  },

  // 清除问询
  clearInquiry() {
    app.clearInquiryState()
    this.loadPhotos()
    wx.showToast({ title: '已清除问询', icon: 'none' })
  },

  // 预览照片
  previewPhoto(e) {
    const id = e.currentTarget.dataset.id
    const photo = this.data.photos.find(p => p._id === id)
    if (photo) {
      app.markPhotoAsSeen(id)
      wx.previewImage({
        current: photo.paths[0],
        urls: photo.paths
      })
    }
  },

  // 在地图上查看
  viewOnMap(e) {
    const id = e.currentTarget.dataset.id
    app.markPhotoAsSeen(id)
    wx.switchTab({
      url: '/pages/map/map'
    })
    app._pendingMapPhotoId = id
  },

  // 删除照片
  deletePhoto(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '确认删除',
      content: '删除后无法恢复，确定要删除吗？',
      confirmColor: '#e74c3c',
      success: async (res) => {
        if (res.confirm) {
          const success = await app.deletePhoto(id)
          if (success) {
            this.loadPhotos()
            wx.showToast({ title: '已删除', icon: 'success' })
          }
        }
      }
    })
  }
})
