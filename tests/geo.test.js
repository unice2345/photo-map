const test = require('node:test')
const assert = require('node:assert/strict')

const {
  getDistance,
  hasValidLocation,
  filterPhotosByLocation,
  sortPhotosByDistance,
  attachDistance
} = require('../utils/geo')

const CENTER = { latitude: 39.9042, longitude: 116.4074 }

function createPhoto(id, latitude, longitude) {
  return {
    _id: id,
    location: { latitude, longitude }
  }
}

test('相同坐标距离为 0', () => {
  assert.equal(getDistance(CENTER.latitude, CENTER.longitude, CENTER.latitude, CENTER.longitude), 0)
})

test('距离计算满足对称性', () => {
  const forward = getDistance(39.9042, 116.4074, 31.2304, 121.4737)
  const backward = getDistance(31.2304, 121.4737, 39.9042, 116.4074)

  assert.ok(forward > 1000)
  assert.ok(Math.abs(forward - backward) < 1e-9)
})

test('非法坐标返回 NaN', () => {
  assert.ok(Number.isNaN(getDistance('39.9', 116.4, 39.9, 116.4)))
  assert.ok(Number.isNaN(getDistance(39.9, 116.4, undefined, 116.4)))
})

test('有效位置判断允许纬度或经度为 0', () => {
  assert.equal(hasValidLocation(createPhoto('zero', 0, 0)), true)
  assert.equal(hasValidLocation({ location: { latitude: null, longitude: 116.4 } }), false)
  assert.equal(hasValidLocation({}), false)
})

test('只保留范围内的有效照片', () => {
  const photos = [
    createPhoto('center', CENTER.latitude, CENTER.longitude),
    createPhoto('near', 39.9142, 116.4074),
    createPhoto('far', 31.2304, 121.4737),
    { _id: 'invalid', location: { latitude: null, longitude: 116.4074 } },
    { _id: 'missing-location' }
  ]

  const results = filterPhotosByLocation(photos, CENTER.latitude, CENTER.longitude, 2)

  assert.deepEqual(results.map(photo => photo._id), ['center', 'near'])
})

test('非法查询参数返回空数组', () => {
  const photos = [createPhoto('center', CENTER.latitude, CENTER.longitude)]

  assert.deepEqual(filterPhotosByLocation(photos, CENTER.latitude, CENTER.longitude, -1), [])
  assert.deepEqual(filterPhotosByLocation(null, CENTER.latitude, CENTER.longitude, 1), [])
})

test('按距离排序且不修改原数组', () => {
  const photos = [
    createPhoto('far', 39.9142, 116.4074),
    createPhoto('center', CENTER.latitude, CENTER.longitude)
  ]

  const results = sortPhotosByDistance(photos, CENTER.latitude, CENTER.longitude)

  assert.deepEqual(results.map(photo => photo._id), ['center', 'far'])
  assert.deepEqual(photos.map(photo => photo._id), ['far', 'center'])
})

test('附加距离字段并保留原照片数据', () => {
  const photos = [createPhoto('center', CENTER.latitude, CENTER.longitude)]
  const results = attachDistance(photos, CENTER.latitude, CENTER.longitude)

  assert.equal(results[0]._distance, '0.00')
  assert.equal(results[0]._id, 'center')
  assert.equal(photos[0]._distance, undefined)
})
