const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')

const { REQUIRED_FILES, runChecks } = require('../scripts/check')

// 动态拼接测试值，避免测试文件本身被密钥扫描器命中
const fakeCloudEnvironment = ['cloud', '1-', 'd9gjpcebsb8fca4e9'].join('')
const fakeAppId = ['wx', '1234567890abcdef'].join('')
const fakePrivateKeyHeader = ['-----BEGIN ', 'PRIVATE KEY', '-----'].join('')
const fakeGithubToken = ['ghp_', '123456789012345678901234567890'].join('')
const fakeGenericValue = ['super', 'secret', 'value'].join('-')
const placeholderAppId = ['wx', 'x'.repeat(16)].join('')

function writeFile(root, relativePath, content) {
  const filePath = path.join(root, ...relativePath.split('/'))
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content)
}

function createFixture(t, { git = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-map-check-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  for (const relativePath of REQUIRED_FILES) {
    writeFile(root, relativePath, `# ${path.basename(relativePath)}\n`)
  }

  writeFile(root, '.gitignore', [
    'config/env.js',
    'project.private.config.json',
    'reference/',
    ''
  ].join('\n'))

  if (git) {
    const result = spawnSync('git', ['init', '-q'], {
      cwd: root,
      encoding: 'utf8'
    })
    assert.equal(result.status, 0, result.stderr)
  }

  return root
}

function gitAdd(root, relativePath) {
  const result = spawnSync('git', ['add', '-f', '--', relativePath], {
    cwd: root,
    encoding: 'utf8'
  })
  assert.equal(result.status, 0, result.stderr)
}

function installChecker(root) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'check.js'), 'utf8')
  writeFile(root, 'scripts/check.js', source)
}

function runCli(root) {
  return spawnSync(process.execPath, [path.join(root, 'scripts', 'check.js')], {
    cwd: root,
    encoding: 'utf8'
  })
}

test('干净的 Git fixture 通过全部检查', t => {
  const root = createFixture(t)
  const result = runChecks(root)

  assert.deepEqual(result.errors, [])
  assert.equal(result.stats.requiredFiles, REQUIRED_FILES.length)
})

test('缺少必备文件时报错', t => {
  const root = createFixture(t)
  fs.rmSync(path.join(root, 'docs', 'DECISIONS.md'))

  const result = runChecks(root)

  assert.ok(result.errors.some(error =>
    error.includes('[REQUIRED_FILE] docs/DECISIONS.md')
  ))
})

test('CLI 缺少必备文件时以非零码退出', t => {
  const root = createFixture(t)
  installChecker(root)
  fs.rmSync(path.join(root, 'docs', 'DECISIONS.md'))

  const result = runCli(root)

  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /\[REQUIRED_FILE\] docs\/DECISIONS\.md/)
})

test('敏感文件被 Git 跟踪时直接报错', t => {
  const root = createFixture(t)

  writeFile(root, 'config/env.js', "module.exports = { cloudEnv: 'your-cloud-env-id' }\n")
  writeFile(root, 'project.private.config.json', '{}\n')
  gitAdd(root, 'config/env.js')
  gitAdd(root, 'project.private.config.json')

  const result = runChecks(root)

  assert.ok(result.errors.some(error =>
    error.includes('[TRACKED_SENSITIVE_FILE] config/env.js')
  ))
  assert.ok(result.errors.some(error =>
    error.includes('[TRACKED_SENSITIVE_FILE] project.private.config.json')
  ))
})

test('疑似密钥命中时报错且不输出敏感原文', t => {
  const root = createFixture(t)

  writeFile(root, 'docs/secrets.md', [
    `cloudEnv: ${fakeCloudEnvironment}`,
    `appid: ${fakeAppId}`,
    fakePrivateKeyHeader,
    `githubToken: ${fakeGithubToken}`,
    `token: "${fakeGenericValue}"`,
    ''
  ].join('\n'))

  const result = runChecks(root)
  const output = result.errors.join('\n')

  for (const ruleName of [
    'cloud-env-id',
    'wechat-appid',
    'private-key-block',
    'github-token',
    'generic-secret-assignment'
  ]) {
    assert.ok(output.includes(ruleName), `缺少规则：${ruleName}`)
  }

  for (const sensitiveValue of [
    fakeCloudEnvironment,
    fakeAppId,
    fakePrivateKeyHeader,
    fakeGithubToken,
    fakeGenericValue
  ]) {
    assert.equal(output.includes(sensitiveValue), false, '错误输出泄露了敏感值')
  }
})

test('CLI 密钥扫描失败时返回非零码且不泄露敏感值', t => {
  const root = createFixture(t)
  installChecker(root)
  writeFile(root, 'docs/secrets.md', `cloudEnv: ${fakeCloudEnvironment}\n`)

  const result = runCli(root)
  const output = `${result.stdout}\n${result.stderr}`

  assert.notEqual(result.status, 0)
  assert.match(output, /\[SECRET_SCAN\] docs\/secrets\.md:1/)
  assert.equal(output.includes(fakeCloudEnvironment), false)
})

test('占位值和被忽略的本地敏感文件不误报', t => {
  const root = createFixture(t)

  writeFile(root, 'docs/placeholders.md', [
    "cloudEnv: 'your-cloud-env-id'",
    `appid: '${placeholderAppId}'`,
    "token: 'your-secret-value'",
    ''
  ].join('\n'))
  writeFile(root, 'config/env.js', `module.exports = { cloudEnv: '${fakeCloudEnvironment}' }\n`)
  writeFile(root, 'project.private.config.json', JSON.stringify({ appid: fakeAppId }))

  const result = runChecks(root)

  assert.deepEqual(result.errors, [])
})

test('非 Git 工作区无法验证跟踪状态时报错', t => {
  const root = createFixture(t, { git: false })
  const result = runChecks(root)

  assert.ok(result.errors.some(error => error.includes('[GIT]')))
})
