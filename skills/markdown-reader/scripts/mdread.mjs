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

const COMMANDS = {
  outline: {
    usage: 'mdread outline <file> [--json] [--max-depth N]',
    description: 'List headings with section line ranges.',
    options: new Set(['help', 'json', 'maxDepth']),
    arguments: [
      ['<file>', 'Markdown file to inspect.']
    ],
    optionHelp: [
      ['--max-depth N', 'Only include headings with depth N or shallower.'],
      ['--json', 'Print headings as JSON.'],
      ['-h, --help', 'Show this command help.']
    ],
    examples: [
      'mdread outline README.md',
      'mdread outline README.md --max-depth 2',
      'mdread outline README.md --json'
    ]
  },
  section: {
    usage: 'mdread section <file> --heading <text-or-slug> [--nth N] [--json]',
    description: 'Extract a section by heading text or slug.',
    options: new Set(['help', 'json', 'heading', 'nth']),
    arguments: [
      ['<file>', 'Markdown file to inspect.']
    ],
    optionHelp: [
      ['--heading TEXT', 'Required heading text, slug, or #anchor to match.'],
      ['--nth N', 'Choose the Nth match when headings are duplicated.'],
      ['--json', 'Print the matched section and content as JSON.'],
      ['-h, --help', 'Show this command help.']
    ],
    examples: [
      'mdread section README.md --heading "Usage"',
      'mdread section README.md --heading usage --nth 2',
      'mdread section README.md --heading "#usage" --json'
    ]
  },
  index: {
    usage: 'mdread index <file> [--json]',
    description: 'Inventory Markdown elements with line ranges.',
    options: new Set(['help', 'json']),
    arguments: [
      ['<file>', 'Markdown file to inspect.']
    ],
    optionHelp: [
      ['--json', 'Print the element inventory as JSON.'],
      ['-h, --help', 'Show this command help.']
    ],
    examples: [
      'mdread index README.md',
      'mdread index README.md --json'
    ]
  },
  anchors: {
    usage: 'mdread anchors <file> [--json]',
    description: 'Check heading slugs and same-file #anchor links.',
    options: new Set(['help', 'json']),
    arguments: [
      ['<file>', 'Markdown file to inspect.']
    ],
    optionHelp: [
      ['--json', 'Print anchor diagnostics as JSON.'],
      ['-h, --help', 'Show this command help.']
    ],
    examples: [
      'mdread anchors README.md',
      'mdread anchors README.md --json'
    ]
  },
  chunks: {
    usage: 'mdread chunks <file> [--target-lines 120] [--include-content] [--json]',
    description: 'Produce section-aware reading chunks.',
    options: new Set(['help', 'json', 'targetLines', 'includeContent']),
    arguments: [
      ['<file>', 'Markdown file to inspect.']
    ],
    optionHelp: [
      ['--target-lines N', 'Aim for chunks of about N source lines.'],
      ['--include-content', 'Include Markdown source text in each chunk.'],
      ['--json', 'Print chunks as JSON.'],
      ['-h, --help', 'Show this command help.']
    ],
    examples: [
      'mdread chunks README.md',
      'mdread chunks README.md --target-lines 80',
      'mdread chunks README.md --include-content --json'
    ]
  }
}

const COMMAND_NAMES = Object.keys(COMMANDS)
const USAGE = formatGlobalHelp()

const OPTION_FLAGS = {
  help: '--help',
  json: '--json',
  includeContent: '--include-content',
  maxDepth: '--max-depth',
  targetLines: '--target-lines',
  heading: '--heading',
  nth: '--nth'
}

class CliError extends Error {
  constructor(message, {code = 'CLI_ERROR', command = undefined, usage = undefined, hint = undefined, details = undefined, cause = undefined} = {}) {
    super(message)
    this.name = 'CliError'
    this.code = code
    this.command = command
    this.usage = usage
    this.hint = hint
    this.details = details
    this.cause = cause
  }
}

function parseArgs(argv) {
  let command
  const positionals = []
  const options = {json: false, includeContent: false}
  const seenOptions = new Set()

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--json') {
      options.json = true
      seenOptions.add('json')
    } else if (arg === '--include-content') {
      options.includeContent = true
      seenOptions.add('includeContent')
    } else if (arg === '--max-depth') {
      options.maxDepth = parsePositiveInt(argv[++i], '--max-depth')
      seenOptions.add('maxDepth')
    } else if (arg === '--target-lines') {
      options.targetLines = parsePositiveInt(argv[++i], '--target-lines')
      seenOptions.add('targetLines')
    } else if (arg === '--heading') {
      options.heading = requireValue(argv[++i], '--heading')
      seenOptions.add('heading')
    } else if (arg === '--nth') {
      options.nth = parsePositiveInt(argv[++i], '--nth')
      seenOptions.add('nth')
    } else if (arg === '--help' || arg === '-h') {
      options.help = true
      seenOptions.add('help')
    } else if (arg.startsWith('--')) {
      throw new CliError(`Unknown option: ${arg}`, {code: 'UNKNOWN_OPTION', usage: USAGE})
    } else if (!command) {
      command = arg
    } else {
      positionals.push(arg)
    }
  }

  return {command, file: positionals[0], extra: positionals.slice(1), options, seenOptions}
}

function requireValue(value, flag) {
  if (!value || value.startsWith('--')) {
    throw new CliError(`${flag} requires a value`, {code: 'MISSING_OPTION_VALUE', usage: USAGE})
  }
  return value
}

function parsePositiveInt(value, flag) {
  const raw = requireValue(value, flag)
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isInteger(parsed) || parsed < 1 || String(parsed) !== raw) {
    throw new CliError(`${flag} must be a positive integer`, {code: 'INVALID_OPTION_VALUE', usage: USAGE})
  }
  return parsed
}

function validateArgs(parsed) {
  const {command, file, extra, options, seenOptions} = parsed
  if (!command) {
    throw new CliError('Missing command.', {
      code: 'MISSING_COMMAND',
      usage: USAGE,
      hint: `Choose one of: ${COMMAND_NAMES.join(', ')}.`
    })
  }

  const spec = COMMANDS[command]
  if (!spec) {
    throw new CliError(`Unknown command: ${command}`, {
      code: 'UNKNOWN_COMMAND',
      usage: USAGE,
      hint: `Choose one of: ${COMMAND_NAMES.join(', ')}.`
    })
  }

  for (const option of seenOptions) {
    if (!spec.options.has(option)) {
      throw new CliError(`${OPTION_FLAGS[option]} is not valid for the ${command} command.`, {
        code: 'INVALID_OPTION_FOR_COMMAND',
        command,
        usage: spec.usage,
        hint: `Run "mdread ${command} --help" for command-specific usage.`
      })
    }
  }

  if (extra.length) {
    throw new CliError(`Unexpected extra argument: ${extra[0]}`, {
      code: 'EXTRA_ARGUMENT',
      command,
      usage: spec.usage,
      hint: 'Quote file paths or heading names that contain spaces.'
    })
  }

  if (!file) {
    throw new CliError(`Missing <file> argument for ${command}.`, {
      code: 'MISSING_FILE',
      command,
      usage: spec.usage,
      hint: `Example: ${spec.examples[0]}`
    })
  }

  if (command === 'section' && !options.heading) {
    throw new CliError('Missing required option: --heading <text-or-slug>.', {
      code: 'MISSING_REQUIRED_OPTION',
      command,
      usage: spec.usage,
      hint: `Example: ${spec.examples[0]}`
    })
  }
}

function printHelp(command = undefined) {
  if (!command) {
    console.log(formatGlobalHelp())
    return
  }
  const spec = COMMANDS[command]
  if (!spec) {
    throw new CliError(`Unknown command: ${command}`, {
      code: 'UNKNOWN_COMMAND',
      usage: USAGE,
      hint: `Choose one of: ${COMMAND_NAMES.join(', ')}.`
    })
  }
  console.log(formatCommandHelp(command, spec))
}

function formatGlobalHelp() {
  return [
    'mdread - Markdown structure inspection',
    '',
    'Usage:',
    '  mdread <command> <file> [options]',
    '  mdread --help',
    '  mdread <command> --help',
    '',
    'Commands:',
    formatRows(COMMAND_NAMES.map(command => [command, COMMANDS[command].description])),
    '',
    'Global options:',
    formatRows([
      ['-h, --help', 'Show help.'],
      ['--json', 'Print JSON output for command results and error reports.']
    ]),
    '',
    'Examples:',
    ...COMMAND_NAMES.map(command => `  ${COMMANDS[command].examples[0]}`)
  ].join('\n')
}

function formatCommandHelp(command, spec) {
  return [
    `${command} - ${spec.description}`,
    '',
    'Usage:',
    `  ${spec.usage}`,
    '',
    'Arguments:',
    formatRows(spec.arguments),
    '',
    'Options:',
    formatRows(spec.optionHelp),
    '',
    'Examples:',
    ...spec.examples.map(example => `  ${example}`)
  ].join('\n')
}

function formatRows(rows) {
  const width = Math.max(...rows.map(([label]) => label.length))
  return rows.map(([label, description]) => `  ${label.padEnd(width)}  ${description}`).join('\n')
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
      throw new CliError('Missing npm dependencies.', {
        code: 'MISSING_DEPENDENCY',
        hint: `Run: cd ${SKILL_DIR} && npm install`,
        details: {cause: error.message}
      })
    }
    throw error
  }
}

function readMarkdown(filePath, command) {
  if (!filePath) {
    const spec = COMMANDS[command]
    throw new CliError(`Missing <file> argument for ${command}.`, {
      code: 'MISSING_FILE',
      command,
      usage: spec?.usage,
      hint: spec ? `Example: ${spec.examples[0]}` : undefined
    })
  }
  const resolved = path.resolve(filePath)
  if (!fs.existsSync(resolved)) {
    throw new CliError(`File not found: ${resolved}`, {
      code: 'FILE_NOT_FOUND',
      command,
      details: {path: resolved, cwd: process.cwd()}
    })
  }
  const stat = fs.statSync(resolved)
  if (!stat.isFile()) {
    throw new CliError(`Not a file: ${resolved}`, {
      code: 'NOT_A_FILE',
      command,
      details: {path: resolved}
    })
  }
  let text
  try {
    text = fs.readFileSync(resolved, 'utf8')
  } catch (error) {
    throw new CliError(`Could not read file: ${resolved}`, {
      code: 'READ_FILE_FAILED',
      command,
      details: {path: resolved, cause: error.message}
    })
  }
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

function normalizeIdentifier(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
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
  if (!options.heading) {
    throw new CliError('Missing required option: --heading <text-or-slug>.', {
      code: 'MISSING_REQUIRED_OPTION',
      command: 'section',
      usage: COMMANDS.section.usage,
      hint: `Example: ${COMMANDS.section.examples[0]}`
    })
  }
  const headings = getHeadings(data.tree, data.totalLines)
  const query = normalizeComparable(stripHash(options.heading))
  const matches = headings.filter(heading => {
    return normalizeComparable(heading.text) === query ||
      normalizeComparable(heading.slug) === query ||
      normalizeComparable(heading.baseSlug) === query
  })

  if (!matches.length) {
    throw new CliError(`No heading matched: ${options.heading}`, {
      code: 'NO_HEADING_MATCH',
      command: 'section',
      hint: 'Use "mdread outline <file>" to list available headings.',
      details: {candidates: headings.map(candidateSummary)}
    })
  }
  if (matches.length > 1 && !options.nth) {
    throw new CliError(`Multiple headings matched: ${options.heading}. Pass --nth N.`, {
      code: 'AMBIGUOUS_HEADING',
      command: 'section',
      usage: COMMANDS.section.usage,
      details: {candidates: matches.map(candidateSummary)}
    })
  }

  const nth = options.nth ?? 1
  if (nth > matches.length) {
    throw new CliError(`--nth ${nth} exceeds ${matches.length} matches`, {
      code: 'NTH_OUT_OF_RANGE',
      command: 'section',
      details: {candidates: matches.map(candidateSummary)}
    })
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
  const htmlAnchors = getHtmlAnchors(data.tree)
  const uniqueSlugs = new Set(headings.map(heading => heading.slug))
  const validAnchors = new Set([...uniqueSlugs, ...htmlAnchors.map(anchor => anchor.target)])
  const duplicateHeadings = duplicatesBy(headings, heading => normalizeComparable(heading.text))
  const duplicateBaseSlugs = duplicatesBy(headings, heading => heading.baseSlug)
  const definitions = getDefinitions(data.tree)
  const anchorLinks = []
  const unresolved = []

  const addAnchorLink = (url, node, extra = {}) => {
    if (!url || !url.startsWith('#')) return
    const target = decodeAnchor(stripHash(url))
    const link = {target, text: toString(node), ...extra, ...positionOf(node)}
    anchorLinks.push(link)
    if (!validAnchors.has(target)) unresolved.push(link)
  }

  visit(data.tree, node => {
    if (node.type === 'link') {
      addAnchorLink(node.url, node)
    } else if (node.type === 'linkReference') {
      const definition = definitions.get(normalizeIdentifier(node.identifier))
      if (!definition) return
      addAnchorLink(definition.url, node, {
        referenceType: node.referenceType,
        identifier: node.identifier,
        definition
      })
    }
  })

  const result = {headings, htmlAnchors, duplicateHeadings, duplicateBaseSlugs, anchorLinks, unresolved}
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

function getDefinitions(tree) {
  const definitions = new Map()
  visit(tree, 'definition', node => {
    const key = normalizeIdentifier(node.identifier)
    if (!definitions.has(key)) {
      definitions.set(key, {
        identifier: node.identifier,
        url: node.url,
        title: node.title ?? null,
        ...positionOf(node)
      })
    }
  })
  return definitions
}

function getHtmlAnchors(tree) {
  const anchors = []
  visit(tree, 'html', node => {
    for (const target of extractHtmlAnchorTargets(node.value ?? '')) {
      anchors.push({target, ...positionOf(node)})
    }
  })
  return anchors
}

function extractHtmlAnchorTargets(value) {
  const targets = []
  const pattern = /\s(?:id|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi
  for (const match of value.matchAll(pattern)) {
    const raw = match[1] ?? match[2] ?? match[3] ?? ''
    const decoded = decodeHtmlAttribute(raw)
    if (decoded) targets.push(decoded)
  }
  return targets
}

function decodeHtmlAttribute(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (match, entity) => {
    const normalized = entity.toLowerCase()
    if (normalized === 'amp') return '&'
    if (normalized === 'quot') return '"'
    if (normalized === 'apos') return "'"
    if (normalized === 'lt') return '<'
    if (normalized === 'gt') return '>'
    if (normalized.startsWith('#x')) return decodeCodePoint(Number.parseInt(normalized.slice(2), 16), match)
    if (normalized.startsWith('#')) return decodeCodePoint(Number.parseInt(normalized.slice(1), 10), match)
    return match
  })
}

function decodeCodePoint(value, fallback) {
  if (!Number.isInteger(value) || value < 0 || value > 0x10ffff) return fallback
  return String.fromCodePoint(value)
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

function printError(error, parsed, wantsJson) {
  const message = error?.message ?? String(error)
  const code = error?.code ?? 'UNEXPECTED_ERROR'
  const command = error?.command ?? parsed?.command ?? null
  const usage = error?.usage ?? (command && COMMANDS[command] ? COMMANDS[command].usage : undefined)
  const hint = error?.hint
  const details = error?.details ?? null

  if (wantsJson) {
    return printJson({
      error: message,
      code,
      command,
      usage: usage ?? null,
      hint: hint ?? null,
      details
    })
  }

  console.error(`mdread: ${message}`)
  if (usage) {
    console.error('')
    printUsageToStderr(usage)
  }
  if (hint) console.error(`Hint: ${hint}`)
  if (details?.candidates?.length) {
    console.error('')
    console.error('Candidates:')
    for (const candidate of details.candidates) {
      console.error(`  ${candidate.index}. H${candidate.depth} ${candidate.text} [${candidate.startLine}-${candidate.endLine}] #${candidate.slug}`)
    }
  }
}

function printUsageToStderr(usage) {
  if (usage.includes('\n')) {
    console.error(usage.trimEnd())
  } else {
    console.error(`Usage: ${usage}`)
  }
}

async function main() {
  let parsed
  try {
    parsed = parseArgs(process.argv.slice(2))
    if (parsed.options.help) {
      printHelp(parsed.command)
      process.exit(0)
    }
    validateArgs(parsed)
    await loadDeps()
    const data = readMarkdown(parsed.file, parsed.command)
    if (parsed.command === 'outline') outline(data, parsed.options)
    else if (parsed.command === 'section') section(data, parsed.options)
    else if (parsed.command === 'index') index(data, parsed.options)
    else if (parsed.command === 'anchors') anchors(data, parsed.options)
    else if (parsed.command === 'chunks') chunks(data, parsed.options)
  } catch (error) {
    const wantsJson = parsed?.options?.json ?? process.argv.includes('--json')
    printError(error, parsed, wantsJson)
    process.exit(1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
