const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const root = path.resolve(__dirname, '..')
const ignoredDirectories = new Set(['.git', '.codebuddy', 'node_modules', 'reference'])
const ignoredFiles = new Set(['project.private.config.json'])
const jsFiles = []
const jsonFiles = []

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) walk(path.join(directory, entry.name))
      continue
    }

    if (!entry.isFile() || ignoredFiles.has(entry.name)) continue

    const filePath = path.join(directory, entry.name)
    if (entry.name.endsWith('.js')) jsFiles.push(filePath)
    if (entry.name.endsWith('.json')) jsonFiles.push(filePath)
  }
}

function relative(filePath) {
  return path.relative(root, filePath)
}

walk(root)

const errors = []

for (const filePath of jsonFiles) {
  try {
    JSON.parse(fs.readFileSync(filePath, 'utf8'))
  } catch (error) {
    errors.push(`[JSON] ${relative(filePath)}\n  ${error.message}`)
  }
}

for (const filePath of jsFiles) {
  const result = spawnSync(process.execPath, ['--check', filePath], {
    encoding: 'utf8'
  })

  if (result.status !== 0) {
    const output = (result.stderr || result.stdout || '').trim()
    errors.push(`[JS] ${relative(filePath)}\n  ${output}`)
  }
}

if (errors.length > 0) {
  console.error(`检查失败，共 ${errors.length} 个问题：\n`)
  console.error(errors.join('\n\n'))
  process.exit(1)
}

console.log(`JSON 检查通过：${jsonFiles.length} 个文件`)
console.log(`JS 语法检查通过：${jsFiles.length} 个文件`)
