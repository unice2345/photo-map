// 地理位置纯逻辑，不依赖 wx API，可直接被 Node 测试加载

const EARTH_RADIUS_KM = 6371

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

function hasValidLocation(photo) {
  return Boolean(
    photo &&
    photo.location &&
    isFiniteNumber(photo.location.latitude) &&
    isFiniteNumber(photo.location.longitude)
  )
}

// 计算两坐标距离（Haversine 公式，返回公里数）
function getDistance(lat1, lon1, lat2, lon2) {
  if (![lat1, lon1, lat2, lon2].every(isFiniteNumber)) return NaN

  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2

  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// 过滤指定范围内的照片
function filterPhotosByLocation(photos, centerLat, centerLng, radiusKm) {
  if (!Array.isArray(photos) || !isFiniteNumber(radiusKm) || radiusKm < 0) return []

  return photos.filter(photo => {
    if (!hasValidLocation(photo)) return false
    const distance = getDistance(
      centerLat,
      centerLng,
      photo.location.latitude,
      photo.location.longitude
    )
    return Number.isFinite(distance) && distance <= radiusKm
  })
}

// 按距离从近到远排序，不修改原数组
function sortPhotosByDistance(photos, centerLat, centerLng) {
  if (!Array.isArray(photos)) return []

  return [...photos].sort((a, b) => {
    const distanceA = getDistance(centerLat, centerLng, a.location.latitude, a.location.longitude)
    const distanceB = getDistance(centerLat, centerLng, b.location.latitude, b.location.longitude)
    return distanceA - distanceB
  })
}

// 为照片附加展示用距离字段
function attachDistance(photos, centerLat, centerLng) {
  if (!Array.isArray(photos)) return []

  return photos.map(photo => ({
    ...photo,
    _distance: getDistance(
      centerLat,
      centerLng,
      photo.location.latitude,
      photo.location.longitude
    ).toFixed(2)
  }))
}

module.exports = {
  getDistance,
  hasValidLocation,
  filterPhotosByLocation,
  sortPhotosByDistance,
  attachDistance
}
