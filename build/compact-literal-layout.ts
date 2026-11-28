import type { ESTree } from 'vite-plus'
import { parseSync, Visitor } from 'vite-plus'

// A table row is one unit; 200 keeps the 41-column ECC rows on one line.
const maxWidth = 200
// Long strings (URLs, user agents) read better one per line than packed into rows.
const maxFilledStringLength = 24

type Edit = { start: number; end: number; text: string }
type DataNode = ESTree.Expression | ESTree.SpreadElement | null
type ObjectMember = ESTree.ObjectPropertyKind

export function compactLiteralLayout(source: string): string {
  const { program, comments, errors } = parseSync('userscript.js', source)
  if (errors.length) throw new Error(errors[0].message)

  const edits: Edit[] = []
  const rendered = new Map<ESTree.Node, string>()

  const lineStart = (index: number) => source.lastIndexOf('\n', index - 1) + 1
  const columnOf = (index: number) => index - lineStart(index)
  const indentOf = (index: number) =>
    source.slice(lineStart(index), index).match(/^[\t ]*/)?.[0] ?? ''
  const lineCount = (text: string) => text.split('\n').length
  const raw = (node: ESTree.Node) => source.slice(node.start, node.end).trim()
  const hasComment = (start: number, end: number) =>
    comments.some((comment) => comment.start >= start && comment.end <= end)

  const textOf = (node: ESTree.Node): string | undefined => {
    const compact = rendered.get(node)
    if (compact !== undefined) return compact
    const text = raw(node)
    return text.includes('\n') ? undefined : text
  }

  function isData(node: DataNode): boolean {
    if (!node) return false
    switch (node.type) {
      case 'Literal':
      case 'Identifier':
      case 'MemberExpression':
      case 'UnaryExpression':
        return true
      case 'ArrayExpression':
        return node.elements.every((element) => isData(element))
      case 'ObjectExpression':
        return node.properties.every(isDataMember)
      case 'SpreadElement':
        return isData(node.argument)
      default:
        return false
    }
  }

  function isDataMember(member: ObjectMember): boolean {
    if (member.type === 'SpreadElement') return isData(member.argument)
    return member.kind === 'init' && !member.computed && !member.method && isData(member.value)
  }

  function memberText(member: ObjectMember): string | undefined {
    if (member.type === 'SpreadElement') {
      const argument = textOf(member.argument)
      return argument === undefined ? undefined : `...${argument}`
    }
    const key = raw(member.key)
    if (member.shorthand) return key
    const value = textOf(member.value)
    return value === undefined ? undefined : `${key}: ${value}`
  }

  const isFillItem = (node: ESTree.ArrayExpressionElement): boolean => {
    if (!node) return false
    if (node.type === 'UnaryExpression') return isFillItem(node.argument)
    if (node.type === 'Literal') {
      if (typeof node.value === 'string') return node.value.length <= maxFilledStringLength
      return (
        typeof node.value === 'number' ||
        typeof node.value === 'boolean' ||
        typeof node.value === 'bigint' ||
        node.value === null
      )
    }
    return node.type === 'Identifier' || node.type === 'MemberExpression'
  }

  const fill = (start: number, texts: string[]) => {
    const indent = indentOf(start)
    const unit = indent.includes('\t') || !indent ? '\t' : '  '
    const continuation = indent + unit
    const lines: string[] = []
    let current = ''
    for (const text of texts) {
      const next = current ? `${current}, ${text}` : text
      if (current && continuation.length + next.length + 1 > maxWidth) {
        lines.push(current)
        current = text
      } else {
        current = next
      }
    }
    if (current) lines.push(current)
    const body = lines
      .map((line, index) => `${continuation}${line}${index === lines.length - 1 ? '' : ','}`)
      .join('\n')
    return `[\n${body}\n${indent}]`
  }

  const replace = (node: ESTree.Node, text: string) => {
    if (lineCount(text) >= lineCount(source.slice(node.start, node.end))) return
    edits.push({ start: node.start, end: node.end, text })
    rendered.set(node, text)
  }

  new Visitor({
    'ArrayExpression:exit'(node) {
      const { elements, start, end } = node
      if (!elements.length || !source.slice(start, end).includes('\n')) return
      if (hasComment(start, end)) return
      const texts: string[] = []
      for (const element of elements) {
        if (!element) return
        const text = textOf(element)
        if (text === undefined) return
        texts.push(text)
      }
      const flat = `[${texts.join(', ')}]`
      if (columnOf(start) + flat.length <= maxWidth) {
        replace(node, flat)
        return
      }
      if (elements.every(isFillItem)) {
        replace(node, fill(start, texts))
        return
      }
      if (elements.every((element) => element?.type === 'ArrayExpression')) {
        if (texts.some((text) => text.includes('\n'))) return
        const indent = indentOf(start)
        const body = texts
          .map((text, index) => `${indent}\t${text}${index === texts.length - 1 ? '' : ','}`)
          .join('\n')
        replace(node, `[\n${body}\n${indent}]`)
      }
    },
    'ObjectExpression:exit'(node) {
      const { properties, start, end } = node
      if (!properties.length || !source.slice(start, end).includes('\n')) return
      if (hasComment(start, end) || !properties.every(isDataMember)) return
      const texts: string[] = []
      for (const property of properties) {
        const text = memberText(property)
        if (text === undefined) return
        texts.push(text)
      }
      const flat = `{ ${texts.join(', ')} }`
      if (columnOf(start) + flat.length <= maxWidth) replace(node, flat)
    },
  }).visit(program)

  const kept: Edit[] = []
  for (const edit of edits.sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (kept.some((outer) => outer.start <= edit.start && outer.end >= edit.end)) continue
    kept.push(edit)
  }

  for (const { start, end, text } of kept.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, start) + text + source.slice(end)
  }
  return source
}
