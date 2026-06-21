import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync, spawnSync} from 'node:child_process'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const bin = path.join(root, 'scripts', 'mdread.mjs')
const fixture = name => path.join(__dirname, 'fixtures', name)

function runJson(args) {
  const stdout = execFileSync(process.execPath, [bin, ...args, '--json'], {encoding: 'utf8'})
  return JSON.parse(stdout)
}

function runText(args) {
  return execFileSync(process.execPath, [bin, ...args], {encoding: 'utf8'})
}

test('outline reports nested heading section ranges', () => {
  const result = runJson(['outline', fixture('basic.md')])
  assert.equal(result.headings.length, 4)
  assert.deepEqual(result.headings.map(h => [h.depth, h.text, h.startLine, h.endLine]), [
    [1, 'Title', 1, 15],
    [2, 'Usage', 5, 12],
    [3, 'Details', 9, 12],
    [2, 'API', 13, 15]
  ])
})

test('section extracts by heading slug', () => {
  const text = runText(['section', fixture('basic.md'), '--heading', 'usage'])
  assert.match(text, /^## Usage/)
  assert.match(text, /### Details/)
  assert.doesNotMatch(text, /## API/)
})

test('section requires nth for duplicate headings', () => {
  const failed = spawnSync(process.execPath, [bin, 'section', fixture('duplicate.md'), '--heading', 'usage'], {encoding: 'utf8'})
  assert.notEqual(failed.status, 0)
  assert.match(failed.stderr, /Multiple headings matched/)

  const result = runJson(['section', fixture('duplicate.md'), '--heading', 'usage', '--nth', '2'])
  assert.equal(result.section.startLine, 7)
  assert.match(result.content, /Second usage/)
})

test('index detects gfm, frontmatter, tasks, links, images, tables, code, and footnotes', () => {
  const result = runJson(['index', fixture('gfm.md')]).index
  assert.equal(result.frontmatter.length, 1)
  assert.equal(result.tasks.length, 2)
  assert.equal(result.links.length, 2)
  assert.equal(result.images.length, 1)
  assert.equal(result.tables.length, 1)
  assert.equal(result.codeBlocks.length, 1)
  assert.equal(result.footnotes.length, 2)
})

test('fenced code and math fake headings are not headings', () => {
  const gfm = runJson(['outline', fixture('gfm.md')])
  assert.deepEqual(gfm.headings.map(h => h.text), ['GFM Fixture', 'Usage'])

  const math = runJson(['outline', fixture('math.md')])
  assert.deepEqual(math.headings.map(h => h.text), ['Math', 'After Math'])
  const index = runJson(['index', fixture('math.md')]).index
  assert.equal(index.mathBlocks.length, 1)
})

test('anchors report duplicate base slugs and unresolved same-file links', () => {
  const result = runJson(['anchors', fixture('anchors.md')]).anchors
  assert.equal(result.duplicateBaseSlugs.length, 1)
  assert.equal(result.unresolved.length, 1)
  assert.equal(result.unresolved[0].target, 'missing')
})

test('chunks work for files with no headings', () => {
  const result = runJson(['chunks', fixture('no-headings.md'), '--target-lines', '2'])
  assert.ok(result.chunks.length >= 2)
  assert.deepEqual(result.chunks[0].path, [])
})

test('max-depth filters outline output', () => {
  const result = runJson(['outline', fixture('basic.md'), '--max-depth', '2'])
  assert.deepEqual(result.headings.map(h => h.text), ['Title', 'Usage', 'API'])
})
