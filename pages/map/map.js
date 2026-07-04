// 地图页面
const app = getApp()

Page({
  data: {
    latitude: 39.9042,
    longitude: 116.4074,
    scale: 12,
    markers: [],
    photosWithLocation: [],
    selectedPhoto: null,
    // 问寻相关
    showInquiry: false,
    inquiryMode: false,
    inquiryLat: null,
    inquiryLng: null,
    inquiryRadius: 1,
    inquiryLocationName: '',
    inquiryLocationAddress: '',
    inquiryResults: [],
    inquirySearched: false,
    loading: false
  },

  onReady() {
    this.mapContext = wx.createMapContext('photoMap')
  },

  onShow() {
    // 恢复问寻状态（从图库切回时）
    this.restoreInquiryState()
    this.loadMarkers()

    // 处理从图库页面跳转来的情况
    if (app._pendingMapPhotoId) {
      const photoId = app._pendingMapPhotoId
      app._pendingMapPhotoId = null
      this.focusOnPhoto(photoId)
    }

    // 先注册回调，再消费通知
    app._onPhotosChanged = (newCount) => {
      console.log('🗺 _onPhotosChanged 触发, newCount:', newCount)
      this.loadMarkers(true)
      wx.showToast({ title: `${newCount} 张新照片 🆕`, icon: 'none', duration: 2000 })
    }

    const count = app.consumeNewPhotoCount()
    if (count > 0) {
      wx.showToast({ title: `${count} 张新照片 🆕`, icon: 'none', duration: 2500 })
    }
  },

  onHide() {
    app._onPhotosChanged = null
  },

  // ---------- 问寻状态恢复 ----------

  restoreInquiryState() {
    if (app._inquiryState && app._inquiryState.active) {
      const s = app._inquiryState
      this.setData({
        inquiryMode: true,
        inquiryLat: s.centerLat,
        inquiryLng: s.centerLng,
        inquiryLocationName: '',
        inquiryLocationAddress: '',
        inquiryRadius: s.radiusKm
      })

      // 重新拉取结果（照片可能已变更）
      app.queryPhotosByLocation(s.centerLat, s.centerLng, s.radiusKm).then(results => {
        this.setData({ inquiryResults: results, inquirySearched: true })
      })
    }
  },

  // ---------- 地图事件 ----------

  // 构建单个标记点
  buildMarker(photo) {
    const isNew = app.isNewPhoto(photo._id)
    return {
      id: photo._id,
      latitude: photo.location.latitude,
      longitude: photo.location.longitude,
      title: photo.description || photo.location.name || '图片',
      iconPath: '/images/marker.png',
      width: 36,
      height: 45,
      label: isNew ? {
        content: '新',
        color: '#fff',
        fontSize: 10,
        bgColor: '#e74c3c',
        borderRadius: 4,
        padding: 3,
        anchorX: 5,
        anchorY: -5
      } : undefined,
      callout: {
        content: `${isNew ? '🆕 ' : ''}${photo.user?.nickName || '匿名'}: ${photo.description || photo.location.name || '图片'}`,
        color: isNew ? '#e74c3c' : '#333',
        fontSize: isNew ? 13 : 12,
        borderRadius: 8,
        bgColor: isNew ? '#fff0f0' : '#fff',
        padding: isNew ? 10 : 8,
        display: 'BYCLICK'
      }
    }
  },

  // 加载标记点
  async loadMarkers(silent = false) {
    this.setData({ loading: true })
    if (!silent) wx.showLoading({ title: '加载中...' })
    const photos = await app.getPhotos()
    if (!silent) wx.hideLoading()

    // 问寻模式下过滤
    let photosWithLocation
    if (app._inquiryState && app._inquiryState.active) {
      const inquiryIds = new Set(app._inquiryState.photoIds)
      photosWithLocation = photos.filter(p =>
        p.location && p.location.latitude && inquiryIds.has(p._id)
      )
    } else {
      photosWithLocation = photos.filter(p => p.location && p.location.latitude)
    }

    const markers = photosWithLocation.map(p => this.buildMarker(p))

    this.setData({ markers, photosWithLocation, loading: false })

    // 有标记时定位
    if (photosWithLocation.length > 0 && !this.data.inquiryMode) {
      const first = photosWithLocation[0]
      this.setData({ latitude: first.location.latitude, longitude: first.location.longitude })
    }
  },

  // 点击标记
  onMarkerTap(e) {
    const markerId = e.detail.markerId

    const photoIndex = this.data.photosWithLocation.findIndex(p => p._id === markerId)
    if (photoIndex < 0) return

    const photo = this.data.photosWithLocation[photoIndex]
    this.setData({ selectedPhoto: photo })

    if (app.markPhotoAsSeen(markerId)) {
      const markers = [...this.data.markers]
      markers[photoIndex] = this.buildMarker(photo)
      this.setData({ markers })
    }
  },

  // 聚焦到指定照片
  focusOnPhoto(photoId) {
    const photo = this.data.photosWithLocation.find(p => p._id === photoId)
    if (photo) {
      this.setData({
        latitude: photo.location.latitude,
        longitude: photo.location.longitude,
        scale: 15,
        selectedPhoto: photo,
        showInquiry: false
      })
    }
  },

  // 问寻结果列表项点击
  onInquiryResultTap(e) {
    const photoId = e.currentTarget.dataset.id
    if (photoId) this.focusOnPhoto(photoId)
  },

  // ---------- 问寻面板 ----------

  toggleInquiry() {
    if (this.data.showInquiry) {
      this.closeInquiry()
    } else {
      this.openInquiry()
    }
  },

  openInquiry() {
    this.setData({ showInquiry: true })
  },

  closeInquiry() {
    this.setData({ showInquiry: false })
  },

  // 搜索地址选点
  pickInquiryLocation() {
    // 在打开微信选点之前清除旧问寻状态，
    // 避免返回时 onShow → restoreInquiryState 用旧值覆盖新选的位置
    if (app._inquiryState && app._inquiryState.active) {
      app.clearInquiryState()
    }
    wx.chooseLocation({
      success: (res) => {
        this.setData({
          inquiryLat: res.latitude,
          inquiryLng: res.longitude,
          inquiryLocationName: res.name || '',
          inquiryLocationAddress: res.address || '',
          inquiryMode: false,
          inquiryResults: [],
          inquirySearched: false
        })
      },
      fail: () => {}
    })
  },

  // 选择范围
  selectRadius(e) {
    const radius = parseFloat(e.currentTarget.dataset.radius)
    this.setData({ inquiryRadius: radius })
  },

  // 执行问寻
  async executeInquiry() {
    const { inquiryLat, inquiryLng, inquiryRadius } = this.data
    if (!inquiryLat) {
      wx.showToast({ title: '请先选择查询位置', icon: 'none' })
      return
    }

    wx.showLoading({ title: '查询中...' })
    const results = await app.queryPhotosByLocation(inquiryLat, inquiryLng, inquiryRadius)
    wx.hideLoading()

    const count = results.length

    // 更新标记
    const photosWithLocation = results.filter(p => p.location && p.location.latitude)
    const markers = photosWithLocation.map(p => this.buildMarker(p))

    this.setData({
      inquiryMode: true,
      inquiryResults: results,
      inquirySearched: true,
      markers,
      photosWithLocation,
      latitude: inquiryLat,
      longitude: inquiryLng,
      scale: this.radiusToScale(inquiryRadius),
      showInquiry: false
    })

    wx.showToast({ title: count > 0 ? `找到 ${count} 张图片` : '该范围内暂无图片', icon: 'none' })
  },

  // 根据半径估算地图缩放级别
  radiusToScale(km) {
    if (km <= 0.5) return 15
    if (km <= 1) return 14
    if (km <= 2) return 13
    if (km <= 5) return 12
    return 10
  },

  // 清除问寻
  clearInquiry() {
    app.clearInquiryState()
    this.setData({
      inquiryMode: false,
      inquiryLat: null,
      inquiryLng: null,
      inquiryLocationName: '',
      inquiryLocationAddress: '',
      inquiryRadius: 1,
      inquiryResults: [],
      inquirySearched: false,
      showInquiry: false
    })
    this.loadMarkers()
    wx.showToast({ title: '已清除问询', icon: 'none' })
  },

  // ---------- 基础功能 ----------

  previewSelectedPhoto() {
    if (this.data.selectedPhoto) {
      wx.previewImage({
        current: this.data.selectedPhoto.paths[0],
        urls: this.data.selectedPhoto.paths
      })
    }
  },

  closePanel() {
    this.setData({ selectedPhoto: null })
  },

  locateToUser() {
    wx.getLocation({
      type: 'gcj02',
      success: (res) => {
        this.setData({
          latitude: res.latitude,
          longitude: res.longitude,
          scale: 14
        })
      },
      fail: () => {
        wx.showToast({ title: '获取位置失败', icon: 'none' })
      }
    })
  },

  onRegionChange(e) {
    // 可用于后续扩展功能
  }
})
