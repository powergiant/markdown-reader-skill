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

function runCli(args) {
  return spawnSync(process.execPath, [bin, ...args], {encoding: 'utf8'})
}

function runFail(args) {
  return runCli(args)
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
  const failed = runFail(['section', fixture('duplicate.md'), '--heading', 'usage'])
  assert.notEqual(failed.status, 0)
  assert.match(failed.stderr, /Multiple headings matched/)
  assert.match(failed.stderr, /Candidates:/)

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

test('anchors resolve reference-style links and html anchors', () => {
  const result = runJson(['anchors', fixture('reference-html-anchors.md')]).anchors
  assert.deepEqual(result.anchorLinks.map(link => link.target), ['title', 'does-not-exist', 'manual', 'legacy'])
  assert.deepEqual(result.htmlAnchors.map(anchor => anchor.target), ['manual', 'legacy'])
  assert.equal(result.unresolved.length, 1)
  assert.equal(result.unresolved[0].target, 'does-not-exist')
  assert.equal(result.unresolved[0].identifier, 'missing')
  assert.equal(result.unresolved[0].definition.url, '#does-not-exist')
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

test('global help exits successfully and explains commands', () => {
  for (const args of [['--help'], ['-h'], ['--json', '--help']]) {
    const result = runCli(args)
    assert.equal(result.status, 0)
    assert.equal(result.stderr, '')
    assert.match(result.stdout, /mdread - Markdown structure inspection/)
    assert.match(result.stdout, /Usage:\n  mdread <command> <file> \[options\]/)
    assert.match(result.stdout, /Commands:/)
    assert.match(result.stdout, /outline\s+List headings with section line ranges\./)
    assert.match(result.stdout, /section\s+Extract a section by heading text or slug\./)
    assert.match(result.stdout, /Global options:/)
    assert.match(result.stdout, /--json\s+Print JSON output for command results and error reports\./)
    assert.match(result.stdout, /Examples:/)
    assert.match(result.stdout, /mdread chunks README\.md/)
  }
})

test('command help exits successfully for every command', () => {
  const cases = [
    ['outline', /--max-depth N\s+Only include headings/, /mdread outline README\.md --max-depth 2/],
    ['section', /--heading TEXT\s+Required heading text/, /mdread section README\.md --heading usage --nth 2/],
    ['index', /--json\s+Print the element inventory as JSON\./, /mdread index README\.md --json/],
    ['anchors', /--json\s+Print anchor diagnostics as JSON\./, /mdread anchors README\.md --json/],
    ['chunks', /--include-content\s+Include Markdown source text/, /mdread chunks README\.md --include-content --json/]
  ]

  for (const [command, optionPattern, examplePattern] of cases) {
    const result = runCli([command, '--help'])
    assert.equal(result.status, 0)
    assert.equal(result.stderr, '')
    assert.match(result.stdout, new RegExp(`^${command} - `))
    assert.match(result.stdout, /Usage:/)
    assert.match(result.stdout, /Arguments:\n  <file>\s+Markdown file to inspect\./)
    assert.match(result.stdout, /Options:/)
    assert.match(result.stdout, optionPattern)
    assert.match(result.stdout, /-h, --help\s+Show this command help\./)
    assert.match(result.stdout, /Examples:/)
    assert.match(result.stdout, examplePattern)
  }
})

test('help before a command shows that command help', () => {
  const result = runCli(['--help', 'outline'])
  assert.equal(result.status, 0)
  assert.equal(result.stderr, '')
  assert.match(result.stdout, /^outline - List headings with section line ranges\./)
  assert.match(result.stdout, /Usage:\n  mdread outline <file> \[--json\] \[--max-depth N\]/)
})

test('command help does not require or read a file argument', () => {
  const result = runCli(['outline', 'missing.md', '--help'])
  assert.equal(result.status, 0)
  assert.equal(result.stderr, '')
  assert.match(result.stdout, /^outline - List headings with section line ranges\./)
  assert.doesNotMatch(result.stdout, /File not found/)
})

test('help for an unknown command reports the unknown command', () => {
  for (const args of [['bogus', '--help'], ['--help', 'bogus']]) {
    const result = runFail(args)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /mdread: Unknown command: bogus/)
    assert.match(result.stderr, /mdread - Markdown structure inspection/)
    assert.match(result.stderr, /Hint: Choose one of: outline, section, index, anchors, chunks\./)
    assert.doesNotMatch(result.stderr, /File not found/)
  }

  const json = runFail(['bogus', '--help', '--json'])
  assert.equal(json.status, 1)
  assert.equal(json.stderr, '')
  const error = JSON.parse(json.stdout)
  assert.equal(error.code, 'UNKNOWN_COMMAND')
  assert.equal(error.command, 'bogus')
  assert.match(error.usage, /mdread - Markdown structure inspection/)
})

test('missing command and file errors include usage and hints', () => {
  const missingCommand = runFail([])
  assert.equal(missingCommand.status, 1)
  assert.equal(missingCommand.stdout, '')
  assert.match(missingCommand.stderr, /mdread: Missing command\./)
  assert.match(missingCommand.stderr, /Usage:\n  mdread <command> <file> \[options\]/)
  assert.match(missingCommand.stderr, /Hint: Choose one of:/)

  const missingFile = runFail(['outline'])
  assert.equal(missingFile.status, 1)
  assert.equal(missingFile.stdout, '')
  assert.match(missingFile.stderr, /mdread: Missing <file> argument for outline\./)
  assert.match(missingFile.stderr, /Usage: mdread outline <file>/)
  assert.match(missingFile.stderr, /Hint: Example: mdread outline README\.md/)
})

test('unknown commands are reported before file access', () => {
  const failed = runFail(['bogus', 'missing.md'])
  assert.equal(failed.status, 1)
  assert.match(failed.stderr, /mdread: Unknown command: bogus/)
  assert.doesNotMatch(failed.stderr, /File not found/)
})

test('command-specific validation reports invalid options and missing required options', () => {
  const invalidOption = runFail(['outline', fixture('basic.md'), '--heading', 'Usage'])
  assert.equal(invalidOption.status, 1)
  assert.match(invalidOption.stderr, /--heading is not valid for the outline command\./)
  assert.match(invalidOption.stderr, /Usage: mdread outline <file>/)

  const missingHeading = runFail(['section', fixture('basic.md')])
  assert.equal(missingHeading.status, 1)
  assert.match(missingHeading.stderr, /mdread: Missing required option: --heading <text-or-slug>\./)
  assert.match(missingHeading.stderr, /Usage: mdread section <file> --heading <text-or-slug>/)
})

test('json errors include stable diagnostic fields', () => {
  const failed = runFail(['outline', '--json'])
  assert.equal(failed.status, 1)
  assert.equal(failed.stderr, '')
  const error = JSON.parse(failed.stdout)
  assert.equal(error.error, 'Missing <file> argument for outline.')
  assert.equal(error.code, 'MISSING_FILE')
  assert.equal(error.command, 'outline')
  assert.equal(error.usage, 'mdread outline <file> [--json] [--max-depth N]')
  assert.equal(error.hint, 'Example: mdread outline README.md')
  assert.equal(error.details, null)
})
