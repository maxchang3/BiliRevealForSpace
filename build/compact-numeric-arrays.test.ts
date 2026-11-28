import { expect, it } from 'vite-plus/test'
import { compactNumericArrays } from './compact-numeric-arrays'

it('keeps numeric table rows readable without relying on their names or changing literal spelling', () => {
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

  expect(compactNumericArrays(source)).toBe(`// 中文 🧪
const renamed = [
  [-1, 0xff, +3.5e2],
  [11, 22,]
];`)
})

it('preserves comments, sparse arrays, expressions, and bracket text in template literals', () => {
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
  1,
  getValue()
];
const quoted = \`[
  1,
  2
]\`;`

  expect(compactNumericArrays(source)).toBe(source)
})

it('keeps rows that would make overly long lines split across lines', () => {
  const entries = Array.from({ length: 50 }, (_, index) => 1000 + index)
  const source = `const longTable = [\n  ${entries.join(',\n  ')}\n];`
  expect(compactNumericArrays(source)).toBe(source)
})
