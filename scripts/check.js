const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const REQUIRED_FILES = [
  'AGENTS.md',
  'docs/PROJECT_CONTEXT.md',
  'docs/DECISIONS.md',
  'docs/VERIFY_CHECKLIST.md'
]

const SENSITIVE_TRACKED_FILES = [
  'config/env.js',
  'project.private.config.json'
]

const IGNORED_DIRECTORIES = new Set(['.git', '.codebuddy', 'node_modules', 'reference'])
const IGNORED_FILES = new Set(['project.private.config.json'])
const MAX_TEXT_FILE_SIZE = 5 * 1024 * 1024
const MAX_GIT_OUTPUT_SIZE = 10 * 1024 * 1024

const TEXT_EXTENSIONS = new Set([
  '.bat', '.cmd', '.conf', '.config', '.css', '.html', '.ini', '.js', '.json',
  '.jsx', '.md', '.ps1', '.sh', '.toml', '.ts', '.tsx', '.txt', '.wxml',
  '.wxss', '.xml', '.yaml', '.yml'
])

const TEXT_FILENAMES = new Set([
  '.gitignore', '.npmrc', 'Dockerfile', 'LICENSE', 'Makefile'
])

const PLACEHOLDER_PATTERN = /(?:your|example|placeholder|changeme|replace|dummy|xxxx|<[^>]*>|\$\{[^}]*\}|\{\{[^}]*\}\}|\.\.\.)/i

const SECRET_RULES = [
  {
    name: 'cloud-env-id',
    pattern: /\bcloud\d*-[a-z0-9]{12,}\b/gi,
    valueIndex: 0
  },
  {
    name: 'wechat-appid',
    pattern: /\bwx[a-z0-9]{16}\b/gi,
    valueIndex: 0
  },
  {
    name: 'private-key-block',
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
    valueIndex: 0
  },
  {
    name: 'aws-access-key',
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
    valueIndex: 0
  },
  {
    name: 'github-token',
    pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
    valueIndex: 0
  },
  {
    name: 'generic-secret-assignment',
    pattern: /["'`]?\b(?:private[_-]?key|secret(?:[_-]?key)?|client[_-]?secret|access[_-]?key|api[_-]?key|auth[_-]?token|access[_-]?token|password|passwd|token)\b["'`]?\s*[:=]\s*["'`]([^"'`\r\n]{8,})["'`]/gi,
    valueIndex: 1
  }
]

function toPosix(filePath) {
  return filePath.split(path.sep).join('/')
}

function relative(root, filePath) {
  return toPosix(path.relative(root, filePath))
}

function resolveProjectPath(root, relativePath) {
  const filePath = path.resolve(root, ...relativePath.split('/'))
  const rootWithSeparator = root.endsWith(path.sep) ? root : `${root}${path.sep}`

  if (filePath !== root && !filePath.startsWith(rootWithSeparator)) return null
  return filePath
}

function isPlaceholder(value) {
  const normalized = String(value || '').trim()
  if (!normalized) return true
  if (PLACEHOLDER_PATTERN.test(normalized)) return true
  return /^x+$/i.test(normalized)
}

function runGit(root, args) {
  return spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: MAX_GIT_OUTPUT_SIZE
  })
}

function checkRequiredFiles(root, errors) {
  let passed = 0

  for (const relativePath of REQUIRED_FILES) {
    const filePath = resolveProjectPath(root, relativePath)

    if (!filePath) {
      errors.push(`[REQUIRED_FILE] ${relativePath}\n  路径超出项目根目录`)
      continue
    }

    try {
      const stat = fs.statSync(filePath)
      if (!stat.isFile()) {
        errors.push(`[REQUIRED_FILE] ${relativePath}\n  路径存在，但不是普通文件`)
        continue
      }

      fs.accessSync(filePath, fs.constants.R_OK)
      passed += 1
    } catch (error) {
      errors.push(`[REQUIRED_FILE] ${relativePath}\n  ${error.message}`)
    }
  }

  return passed
}

function collectProjectFiles(root, errors) {
  const jsFiles = []
  const jsonFiles = []

  function walk(directory) {
    let entries

    try {
      entries = fs.readdirSync(directory, { withFileTypes: true })
    } catch (error) {
      errors.push(`[FS] ${relative(root, directory)}\n  ${error.message}`)
      return
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRECTORIES.has(entry.name)) walk(path.join(directory, entry.name))
        continue
      }

      if (!entry.isFile() || IGNORED_FILES.has(entry.name)) continue

      const filePath = path.join(directory, entry.name)
      if (entry.name.endsWith('.js')) jsFiles.push(filePath)
      if (entry.name.endsWith('.json')) jsonFiles.push(filePath)
    }
  }

  walk(root)
  return { jsFiles, jsonFiles }
}

function checkGitRepository(root, errors) {
  const result = runGit(root, ['rev-parse', '--is-inside-work-tree'])

  if (result.error) {
    errors.push(`[GIT] 无法执行 git\n  ${result.error.message}`)
    return false
  }

  if (result.status !== 0 || result.stdout.trim() !== 'true') {
    const output = (result.stderr || result.stdout || '').trim()
    errors.push(`[GIT] 当前目录不是可用的 Git 工作区\n  ${output}`)
    return false
  }

  return true
}

function isGitTracked(root, relativePath) {
  const result = runGit(root, ['ls-files', '--error-unmatch', '--', relativePath])

  if (result.error) {
    return { tracked: false, error: result.error.message }
  }

  if (result.status === 0) return { tracked: true }
  if (result.status === 1) return { tracked: false }

  return {
    tracked: false,
    error: (result.stderr || result.stdout || '').trim()
  }
}

function checkTrackedSensitiveFiles(root, errors) {
  const trackedFiles = new Set()

  for (const relativePath of SENSITIVE_TRACKED_FILES) {
    const result = isGitTracked(root, relativePath)

    if (result.tracked) {
      trackedFiles.add(relativePath)
      errors.push(`[TRACKED_SENSITIVE_FILE] ${relativePath}\n  敏感文件已被 Git 跟踪，禁止提交`)
      continue
    }

    if (result.error) {
      errors.push(`[GIT] 无法检查文件跟踪状态：${relativePath}\n  ${result.error}`)
    }
  }

  return trackedFiles
}

function getGitCandidateFiles(root, errors) {
  const result = runGit(root, [
    'ls-files', '-z', '--cached', '--others', '--exclude-standard'
  ])

  if (result.error) {
    errors.push(`[GIT] 无法获取候选文件列表\n  ${result.error.message}`)
    return []
  }

  if (result.status !== 0) {
    const output = (result.stderr || result.stdout || '').trim()
    errors.push(`[GIT] 无法获取候选文件列表\n  ${output}`)
    return []
  }

  const files = []

  for (const relativePath of result.stdout.split('\0').filter(Boolean)) {
    const filePath = resolveProjectPath(root, relativePath)

    if (!filePath) {
      errors.push(`[SECRET_SCAN] ${relativePath}\n  Git 返回了项目根目录之外的路径`)
      continue
    }

    files.push(filePath)
  }

  return files
}

function isTextFile(filePath) {
  const fileName = path.basename(filePath)
  const extension = path.extname(fileName).toLowerCase()

  return TEXT_EXTENSIONS.has(extension) ||
    TEXT_FILENAMES.has(fileName) ||
    fileName.startsWith('.env')
}

function readTextFile(filePath) {
  const stat = fs.lstatSync(filePath)

  if (stat.isSymbolicLink() || !stat.isFile()) return { skip: true }
  if (stat.size > MAX_TEXT_FILE_SIZE) {
    return { error: `文件大小超过 ${MAX_TEXT_FILE_SIZE} 字节，拒绝静默跳过扫描` }
  }

  const buffer = fs.readFileSync(filePath)
  if (buffer.includes(0)) return { skip: true }

  return { content: buffer.toString('utf8') }
}

function scanLine(line, lineNumber, relativePath, errors, reported) {
  for (const rule of SECRET_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags)
    let match

    while ((match = regex.exec(line)) !== null) {
      const value = match[rule.valueIndex] || match[0]
      if (isPlaceholder(value)) continue

      const key = `${relativePath}:${lineNumber}:${rule.name}`
      if (!reported.has(key)) {
        reported.add(key)
        errors.push(
          `[SECRET_SCAN] ${relativePath}:${lineNumber}\n` +
          `  命中规则：${rule.name}（敏感值已隐藏）`
        )
      }

      if (match[0].length === 0) regex.lastIndex += 1
    }
  }
}

function scanSecrets(root, candidateFiles, trackedSensitiveFiles, errors) {
  const reported = new Set()
  let scannedFiles = 0

  for (const filePath of candidateFiles) {
    const relativePath = relative(root, filePath)

    if (!isTextFile(filePath) || trackedSensitiveFiles.has(relativePath)) continue

    let result
    try {
      result = readTextFile(filePath)
    } catch (error) {
      if (error.code === 'ENOENT') continue
      errors.push(`[SECRET_SCAN] ${relativePath}\n  无法读取文件：${error.message}`)
      continue
    }

    if (result.error) {
      errors.push(`[SECRET_SCAN] ${relativePath}\n  ${result.error}`)
      continue
    }

    if (result.skip) continue

    scannedFiles += 1
    result.content.split(/\r?\n/).forEach((line, index) => {
      scanLine(line, index + 1, relativePath, errors, reported)
    })
  }

  return scannedFiles
}

function checkJsonFiles(jsonFiles, root, errors) {
  for (const filePath of jsonFiles) {
    try {
      JSON.parse(fs.readFileSync(filePath, 'utf8'))
    } catch (error) {
      errors.push(`[JSON] ${relative(root, filePath)}\n  ${error.message}`)
    }
  }
}

function checkJavaScriptFiles(jsFiles, root, errors) {
  for (const filePath of jsFiles) {
    const result = spawnSync(process.execPath, ['--check', filePath], {
      encoding: 'utf8'
    })

    if (result.status !== 0) {
      const output = (result.stderr || result.stdout || '').trim()
      errors.push(`[JS] ${relative(root, filePath)}\n  ${output}`)
    }
  }
}

function runChecks(root) {
  const errors = []
  const requiredFiles = checkRequiredFiles(root, errors)
  const { jsFiles, jsonFiles } = collectProjectFiles(root, errors)
  let scannedTextFiles = 0

  if (checkGitRepository(root, errors)) {
    const trackedSensitiveFiles = checkTrackedSensitiveFiles(root, errors)
    const candidateFiles = getGitCandidateFiles(root, errors)
    scannedTextFiles = scanSecrets(root, candidateFiles, trackedSensitiveFiles, errors)
  }

  checkJsonFiles(jsonFiles, root, errors)
  checkJavaScriptFiles(jsFiles, root, errors)

  return {
    errors,
    stats: {
      requiredFiles,
      scannedTextFiles,
      jsonFiles: jsonFiles.length,
      jsFiles: jsFiles.length
    }
  }
}

function printResult(result) {
  const { errors, stats } = result

  if (errors.length > 0) {
    console.error(`检查失败，共 ${errors.length} 个问题：\n`)
    console.error(errors.join('\n\n'))
    return 1
  }

  console.log(`必备文件检查通过：${stats.requiredFiles} 个文件`)
  console.log(`疑似密钥扫描通过：${stats.scannedTextFiles} 个文本文件`)
  console.log(`JSON 检查通过：${stats.jsonFiles} 个文件`)
  console.log(`JS 语法检查通过：${stats.jsFiles} 个文件`)
  return 0
}

if (require.main === module) {
  const root = path.resolve(__dirname, '..')
  process.exitCode = printResult(runChecks(root))
}

module.exports = {
  REQUIRED_FILES,
  SENSITIVE_TRACKED_FILES,
  isPlaceholder,
  runChecks
}
