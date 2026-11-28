import { parseSync } from 'vite-plus'
import { expect, it } from 'vite-plus/test'
import { compactLiteralLayout } from './compact-literal-layout'

const parses = (source: string) => parseSync('result.js', source).errors.length === 0

it('inlines literal tables without changing numeric literal spelling', () => {
  const source = `// 中文 🧪
const renamed = [
  [
    -1,
    0xff,
    +3.5e2
  ],
  [
    11,
    22,
  ]
];`

  expect(compactLiteralLayout(source)).toBe(`// 中文 🧪
const renamed = [[-1, 0xff, +3.5e2], [11, 22]];`)
})

it('keeps comments, sparse arrays, multiline expressions, and template text intact', () => {
  const source = `const documented = [
  1, // first value
  2
];
const sparse = [
  1,
  ,
  2
];
const dynamic = [
  () => {
    return getValue()
  }
];
const quoted = \`[
  1,
  2
]\`;`

  expect(compactLiteralLayout(source)).toBe(source)
})

it('collapses a short array containing an expression', () => {
  const source = `const mixed = [
  1,
  getValue()
];`
  expect(compactLiteralLayout(source)).toBe(`const mixed = [1, getValue()];`)
})

it('fills a long numeric array instead of leaving one element per line', () => {
  const values = Array.from({ length: 50 }, (_, index) => 1000 + index)
  const source = `const longTable = [\n${values.map((value) => `  ${value}`).join(',\n')}\n];`
  const result = compactLiteralLayout(source)

  expect(result).not.toBe(source)
  expect(result.split('\n').length).toBeLessThan(source.split('\n').length)
  expect(Math.max(...result.split('\n').map((line) => line.length))).toBeLessThanOrEqual(200)
  expect(parses(result)).toBe(true)
  expect(compactLiteralLayout(result)).toBe(result)
})

it('inlines data objects and preserves shorthand and nested literals', () => {
  const source = `const map = {
  L: LOW,
  M: MEDIUM,
  Q: QUARTILE,
  H: HIGH
};
const flags = {
  clear,
  show
};
const config = {
  retry: {
    count: 2,
    delay: 100
  },
  label: "x"
};
const emptyValues = {
  list: [],
  map: {}
};`

  expect(compactLiteralLayout(source))
    .toBe(`const map = { L: LOW, M: MEDIUM, Q: QUARTILE, H: HIGH };
const flags = { clear, show };
const config = { retry: { count: 2, delay: 100 }, label: "x" };
const emptyValues = { list: [], map: {} };`)
})

it('does not inline objects containing functions or comments', () => {
  const source = `const handlers = {
  onload: (response) => {
    cleanup(response)
  },
  onerror: () => fail()
};
const options = {
  // keep
  a: 1
};`

  expect(compactLiteralLayout(source)).toBe(source)
})

it('keeps string contents byte-for-byte when collapsing', () => {
  const source = `const labels = {
  "a  b": "c  d",
  "e": "f"
};
const words = [
  "a  b",
  "c  d"
];`

  expect(compactLiteralLayout(source)).toBe(`const labels = { "a  b": "c  d", "e": "f" };
const words = ["a  b", "c  d"];`)
})

it('keeps table rows as rows when the whole table does not fit', () => {
  const rows = Array.from({ length: 6 }, (_, row) =>
    Array.from({ length: 10 }, (_, column) => row * 10 + column),
  )
  const source = `const table = [\n${rows
    .map((row) => `  [\n${row.map((value) => `    ${value}`).join(',\n')}\n  ]`)
    .join(',\n')}\n];`
  const result = compactLiteralLayout(source)
  const lines = result.split('\n')

  expect(lines).toHaveLength(8)
  expect(lines.slice(1, -1).every((line) => line.startsWith('\t['))).toBe(true)
  expect(parses(result)).toBe(true)
  expect(compactLiteralLayout(result)).toBe(result)
})

it('never expands an already single-line literal', () => {
  const values = Array.from({ length: 80 }, (_, index) => 1000 + index)
  const source = `const alreadyCompact = [${values.join(', ')}];`
  expect(compactLiteralLayout(source)).toBe(source)
})
