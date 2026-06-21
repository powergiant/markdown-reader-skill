#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import {fileURLToPath} from 'node:url'
let unified
let remarkParse
let remarkGfm
let remarkFrontmatter
let remarkMath
let toString
let visit
let GithubSlugger

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const SKILL_DIR = path.resolve(SCRIPT_DIR, '..')

const USAGE = `Usage:
  mdread outline <file> [--json] [--max-depth N]
  mdread section <file> --heading <text-or-slug> [--nth N] [--json]
  mdread index <file> [--json]
  mdread anchors <file> [--json]
  mdread chunks <file> [--target-lines 120] [--include-content] [--json]

Commands:
  outline   List headings with section line ranges.
  section   Extract a section by heading text or slug.
  index     Inventory Markdown elements with line ranges.
  anchors   Check heading slugs and same-file #anchor links.
  chunks    Produce section-aware reading chunks.
`

class CliError extends Error {
  constructor(message, details = undefined) {
    super(message)
    this.name = 'CliError'
    this.details = details
  }
}

function parseArgs(argv) {
  const args = [...argv]
  const command = args.shift()
  const positionals = []
  const options = {json: false, includeContent: false}

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    if (arg === '--json') {
      options.json = true
    } else if (arg === '--include-content') {
      options.includeContent = true
    } else if (arg === '--max-depth') {
      options.maxDepth = parsePositiveInt(args[++i], '--max-depth')
    } else if (arg === '--target-lines') {
      options.targetLines = parsePositiveInt(args[++i], '--target-lines')
    } else if (arg === '--heading') {
      options.heading = requireValue(args[++i], '--heading')
    } else if (arg === '--nth') {
      options.nth = parsePositiveInt(args[++i], '--nth')
    } else if (arg === '--help' || arg === '-h') {
      options.help = true
    } else if (arg.startsWith('--')) {
      throw new CliError(`Unknown option: ${arg}`)
    } else {
      positionals.push(arg)
    }
  }

  return {command, file: positionals[0], extra: positionals.slice(1), options}
}

function requireValue(value, flag) {
  if (!value || value.startsWith('--')) throw new CliError(`${flag} requires a value`)
  return value
}

function parsePositiveInt(value, flag) {
  const raw = requireValue(value, flag)
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isInteger(parsed) || parsed < 1 || String(parsed) !== raw) {
    throw new CliError(`${flag} must be a positive integer`)
  }
  return parsed
}

async function loadDeps() {
  if (unified) return
  try {
    ;({unified} = await import('unified'))
    ;({default: remarkParse} = await import('remark-parse'))
    ;({default: remarkGfm} = await import('remark-gfm'))
    ;({default: remarkFrontmatter} = await import('remark-frontmatter'))
    ;({default: remarkMath} = await import('remark-math'))
    ;({toString} = await import('mdast-util-to-string'))
    ;({visit} = await import('unist-util-visit'))
    ;({default: GithubSlugger} = await import('github-slugger'))
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND' || String(error?.message ?? '').includes('Cannot find package')) {
      throw new CliError(`Missing npm dependencies. Run: cd ${SKILL_DIR} && npm install`, {cause: error.message})
    }
    throw error
  }
}

function readMarkdown(filePath) {
  if (!filePath) throw new CliError('Missing <file> argument')
  const resolved = path.resolve(filePath)
  if (!fs.existsSync(resolved)) throw new CliError(`File not found: ${resolved}`)
  const stat = fs.statSync(resolved)
  if (!stat.isFile()) throw new CliError(`Not a file: ${resolved}`)
  const text = fs.readFileSync(resolved, 'utf8')
  const tree = unified()
    .use(remarkParse)
    .use(remarkFrontmatter, ['yaml', 'toml'])
    .use(remarkGfm)
    .use(remarkMath)
    .parse(text)
  return {file: resolved, text, tree, lines: splitLines(text), totalLines: countLines(text)}
}

function splitLines(text) {
  const lines = text.split(/\r\n|\r|\n/)
  if (/\r\n$|\r$|\n$/.test(text)) lines.pop()
  return lines
}

function countLines(text) {
  if (text.length === 0) return 0
  return splitLines(text).length
}

function positionOf(node) {
  if (!node.position) return undefined
  return {
    startLine: node.position.start.line,
    startColumn: node.position.start.column,
    endLine: node.position.end.line,
    endColumn: node.position.end.column
  }
}

function getHeadings(tree, totalLines) {
  const slugger = new GithubSlugger()
  const headings = []
  const stack = []

  visit(tree, 'heading', node => {
    const text = toString(node).trim()
    const uniqueSlug = slugger.slug(text)
    const baseSlug = slugBase(text)
    const startLine = node.position?.start?.line
    const headingEndLine = node.position?.end?.line
    if (!startLine || !headingEndLine) return

    while (stack.length && stack[stack.length - 1].depth >= node.depth) stack.pop()
    const pathParts = [...stack.map(item => item.text), text]
    const heading = {
      index: headings.length + 1,
      depth: node.depth,
      text,
      slug: uniqueSlug,
      baseSlug,
      startLine,
      headingEndLine,
      endLine: totalLines,
      path: pathParts
    }
    headings.push(heading)
    stack.push(heading)
  })

  for (let i = 0; i < headings.length; i += 1) {
    const current = headings[i]
    const nextBoundary = headings.slice(i + 1).find(next => next.depth <= current.depth)
    current.endLine = nextBoundary ? nextBoundary.startLine - 1 : totalLines
  }

  return headings
}

function slugBase(text) {
  const slugger = new GithubSlugger()
  return slugger.slug(text)
}

function normalizeComparable(value) {
  return value.trim().toLowerCase()
}

function outline(data, options) {
  let headings = getHeadings(data.tree, data.totalLines)
  if (options.maxDepth) headings = headings.filter(heading => heading.depth <= options.maxDepth)
  if (options.json) return printJson({command: 'outline', file: data.file, headings})
  if (!headings.length) {
    console.log('No headings found.')
    return
  }
  for (const heading of headings) {
    const indent = '  '.repeat(Math.max(0, heading.depth - 1))
    console.log(`${indent}- H${heading.depth} ${heading.text} [${heading.startLine}-${heading.endLine}] #${heading.slug}`)
  }
}

function section(data, options) {
  if (!options.heading) throw new CliError('section requires --heading <text-or-slug>')
  const headings = getHeadings(data.tree, data.totalLines)
  const query = normalizeComparable(stripHash(options.heading))
  const matches = headings.filter(heading => {
    return normalizeComparable(heading.text) === query ||
      normalizeComparable(heading.slug) === query ||
      normalizeComparable(heading.baseSlug) === query
  })

  if (!matches.length) {
    throw new CliError(`No heading matched: ${options.heading}`, {candidates: headings.map(candidateSummary)})
  }
  if (matches.length > 1 && !options.nth) {
    throw new CliError(`Multiple headings matched: ${options.heading}. Pass --nth N.`, {candidates: matches.map(candidateSummary)})
  }

  const nth = options.nth ?? 1
  if (nth > matches.length) {
    throw new CliError(`--nth ${nth} exceeds ${matches.length} matches`, {candidates: matches.map(candidateSummary)})
  }

  const match = matches[nth - 1]
  const content = sliceLines(data.lines, match.startLine, match.endLine)
  if (options.json) return printJson({command: 'section', file: data.file, section: match, content})
  process.stdout.write(content)
  if (content && !content.endsWith('\n')) process.stdout.write('\n')
}

function index(data, options) {
  const headings = getHeadings(data.tree, data.totalLines)
  const items = {
    frontmatter: [],
    headings,
    links: [],
    images: [],
    definitions: [],
    tasks: [],
    tables: [],
    codeBlocks: [],
    mathBlocks: [],
    htmlBlocks: [],
    footnotes: []
  }

  visit(data.tree, node => {
    const pos = positionOf(node)
    if (!pos) return
    if (node.type === 'yaml' || node.type === 'toml') {
      items.frontmatter.push({type: node.type, ...pos})
    } else if (node.type === 'link') {
      items.links.push({url: node.url, title: node.title ?? null, text: toString(node), ...pos})
    } else if (node.type === 'linkReference') {
      items.links.push({referenceType: node.referenceType, identifier: node.identifier, text: toString(node), ...pos})
    } else if (node.type === 'image') {
      items.images.push({url: node.url, title: node.title ?? null, alt: node.alt ?? '', ...pos})
    } else if (node.type === 'imageReference') {
      items.images.push({referenceType: node.referenceType, identifier: node.identifier, alt: node.alt ?? '', ...pos})
    } else if (node.type === 'definition') {
      items.definitions.push({identifier: node.identifier, url: node.url, title: node.title ?? null, ...pos})
    } else if (node.type === 'listItem' && typeof node.checked === 'boolean') {
      items.tasks.push({checked: node.checked, text: toString(node), ...pos})
    } else if (node.type === 'table') {
      items.tables.push({rows: Array.isArray(node.children) ? node.children.length : 0, ...pos})
    } else if (node.type === 'code') {
      items.codeBlocks.push({lang: node.lang ?? null, meta: node.meta ?? null, ...pos})
    } else if (node.type === 'math') {
      items.mathBlocks.push({valueLength: node.value?.length ?? 0, ...pos})
    } else if (node.type === 'html') {
      items.htmlBlocks.push({...pos})
    } else if (node.type === 'footnoteDefinition' || node.type === 'footnoteReference') {
      items.footnotes.push({type: node.type, identifier: node.identifier, ...pos})
    }
  })

  if (options.json) return printJson({command: 'index', file: data.file, index: items})
  printIndex(items)
}

function anchors(data, options) {
  const headings = getHeadings(data.tree, data.totalLines)
  const uniqueSlugs = new Set(headings.map(heading => heading.slug))
  const duplicateHeadings = duplicatesBy(headings, heading => normalizeComparable(heading.text))
  const duplicateBaseSlugs = duplicatesBy(headings, heading => heading.baseSlug)
  const anchorLinks = []
  const unresolved = []

  visit(data.tree, 'link', node => {
    if (!node.url || !node.url.startsWith('#')) return
    const target = decodeAnchor(stripHash(node.url))
    const link = {target, text: toString(node), ...positionOf(node)}
    anchorLinks.push(link)
    if (!uniqueSlugs.has(target)) unresolved.push(link)
  })

  const result = {headings, duplicateHeadings, duplicateBaseSlugs, anchorLinks, unresolved}
  if (options.json) return printJson({command: 'anchors', file: data.file, anchors: result})
  if (!headings.length) console.log('No headings found.')
  if (duplicateHeadings.length) {
    console.log('Duplicate heading text:')
    for (const group of duplicateHeadings) printDuplicateGroup(group)
  }
  if (duplicateBaseSlugs.length) {
    console.log('Duplicate base slugs:')
    for (const group of duplicateBaseSlugs) printDuplicateGroup(group, 'baseSlug')
  }
  if (unresolved.length) {
    console.log('Unresolved same-file anchors:')
    for (const link of unresolved) console.log(`- #${link.target} at ${link.startLine}:${link.startColumn} (${link.text})`)
  }
  if (!duplicateHeadings.length && !duplicateBaseSlugs.length && !unresolved.length) {
    console.log('Anchors OK.')
  }
}

function chunks(data, options) {
  const targetLines = options.targetLines ?? 120
  const headings = getHeadings(data.tree, data.totalLines)
  const chunks = makeChunks(data, headings, targetLines, Boolean(options.includeContent))
  if (options.json) return printJson({command: 'chunks', file: data.file, targetLines, chunks})
  if (!chunks.length) {
    console.log('No content chunks.')
    return
  }
  for (const chunk of chunks) {
    const label = chunk.path?.length ? chunk.path.join(' > ') : '(document)'
    console.log(`- ${chunk.startLine}-${chunk.endLine} ${label}`)
    if (options.includeContent && chunk.content) {
      console.log('')
      console.log(chunk.content)
      console.log('')
    }
  }
}

function makeChunks(data, headings, targetLines, includeContent) {
  if (data.totalLines === 0) return []
  const chunks = []
  const addChunk = (startLine, endLine, pathParts = []) => {
    if (startLine > endLine) return
    const base = {startLine, endLine, lineCount: endLine - startLine + 1, path: pathParts}
    if (includeContent) base.content = sliceLines(data.lines, startLine, endLine)
    chunks.push(base)
  }
  const splitRange = (startLine, endLine, pathParts = []) => {
    for (let start = startLine; start <= endLine; start += targetLines) {
      addChunk(start, Math.min(endLine, start + targetLines - 1), pathParts)
    }
  }
  const directChildren = heading => {
    const contained = headings.filter(candidate => candidate.startLine > heading.startLine && candidate.endLine <= heading.endLine && candidate.depth > heading.depth)
    if (!contained.length) return []
    const minDepth = Math.min(...contained.map(candidate => candidate.depth))
    return contained.filter(candidate => candidate.depth === minDepth)
  }
  const chunkHeading = heading => {
    const length = heading.endLine - heading.startLine + 1
    if (length <= targetLines) {
      addChunk(heading.startLine, heading.endLine, heading.path)
      return
    }
    const children = directChildren(heading)
    if (!children.length) {
      splitRange(heading.startLine, heading.endLine, heading.path)
      return
    }
    if (heading.startLine <= children[0].startLine - 1) {
      splitRange(heading.startLine, children[0].startLine - 1, heading.path)
    }
    for (const child of children) chunkHeading(child)
  }

  if (!headings.length) {
    splitRange(1, data.totalLines, [])
    return chunks
  }

  const minDepth = Math.min(...headings.map(heading => heading.depth))
  const roots = headings.filter(heading => heading.depth === minDepth)
  if (roots[0].startLine > 1) splitRange(1, roots[0].startLine - 1, [])
  for (const root of roots) chunkHeading(root)
  return chunks
}

function printIndex(items) {
  const sections = [
    ['Frontmatter', items.frontmatter],
    ['Headings', items.headings],
    ['Links', items.links],
    ['Images', items.images],
    ['Definitions', items.definitions],
    ['Tasks', items.tasks],
    ['Tables', items.tables],
    ['Code blocks', items.codeBlocks],
    ['Math blocks', items.mathBlocks],
    ['HTML blocks', items.htmlBlocks],
    ['Footnotes', items.footnotes]
  ]
  for (const [label, values] of sections) {
    console.log(`${label}: ${values.length}`)
    for (const value of values.slice(0, 20)) {
      console.log(`  - ${summarizeItem(value)}`)
    }
    if (values.length > 20) console.log(`  ... ${values.length - 20} more`)
  }
}

function summarizeItem(item) {
  const range = `${item.startLine ?? '?'}-${item.endLine ?? item.startLine ?? '?'}`
  if (item.depth) return `H${item.depth} ${item.text} [${item.startLine}-${item.endLine}] #${item.slug}`
  if (item.url) return `${item.text ?? item.alt ?? item.identifier ?? item.url} -> ${item.url} [${range}]`
  if (typeof item.checked === 'boolean') return `[${item.checked ? 'x' : ' '}] ${item.text} [${range}]`
  if (item.lang !== undefined) return `${item.lang ?? 'plain'} code [${range}]`
  if (item.rows !== undefined) return `table rows=${item.rows} [${range}]`
  if (item.identifier) return `${item.type ?? 'definition'} ${item.identifier} [${range}]`
  return `[${range}]`
}

function duplicatesBy(values, keyFn) {
  const groups = new Map()
  for (const value of values) {
    const key = keyFn(value)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(value)
  }
  return [...groups.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([key, group]) => ({key, items: group.map(candidateSummary)}))
}

function printDuplicateGroup(group, field = 'text') {
  console.log(`- ${group.key}`)
  for (const item of group.items) {
    const value = item[field] ?? item.text
    console.log(`  - ${value} at ${item.startLine}-${item.endLine} (#${item.slug})`)
  }
}

function candidateSummary(heading) {
  return {
    index: heading.index,
    depth: heading.depth,
    text: heading.text,
    slug: heading.slug,
    baseSlug: heading.baseSlug,
    startLine: heading.startLine,
    endLine: heading.endLine,
    path: heading.path
  }
}

function stripHash(value) {
  return value.startsWith('#') ? value.slice(1) : value
}

function decodeAnchor(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function sliceLines(lines, startLine, endLine) {
  return lines.slice(startLine - 1, endLine).join('\n')
}

function printJson(value) {
  console.log(JSON.stringify(value, null, 2))
}

async function main() {
  let parsed
  try {
    parsed = parseArgs(process.argv.slice(2))
    if (!parsed.command || parsed.options.help) {
      console.log(USAGE.trimEnd())
      process.exit(parsed.options.help ? 0 : 1)
    }
    if (parsed.extra.length) throw new CliError(`Unexpected extra argument: ${parsed.extra[0]}`)
    await loadDeps()
    const data = readMarkdown(parsed.file)
    if (parsed.command === 'outline') outline(data, parsed.options)
    else if (parsed.command === 'section') section(data, parsed.options)
    else if (parsed.command === 'index') index(data, parsed.options)
    else if (parsed.command === 'anchors') anchors(data, parsed.options)
    else if (parsed.command === 'chunks') chunks(data, parsed.options)
    else throw new CliError(`Unknown command: ${parsed.command}`)
  } catch (error) {
    const wantsJson = parsed?.options?.json ?? process.argv.includes('--json')
    if (wantsJson) {
      printJson({error: error.message, details: error.details ?? null})
    } else {
      console.error(`mdread: ${error.message}`)
      if (error.details?.candidates) {
        for (const candidate of error.details.candidates) {
          console.error(`- ${candidate.text} [${candidate.startLine}-${candidate.endLine}] #${candidate.slug}`)
        }
      }
    }
    process.exit(1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
