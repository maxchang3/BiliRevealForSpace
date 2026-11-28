import { parseSync, Visitor } from 'vite-plus'

const maxArrayWidth = 200

export function compactNumericArrays(source: string): string {
  const { program, comments, errors } = parseSync('userscript.js', source)
  if (errors.length) throw new Error(errors[0].message)

  const edits: { start: number; end: number; text: string }[] = []
  new Visitor({
    ArrayExpression({ start, end, elements }) {
      const content = source.slice(start + 1, end - 1)
      if (!content.includes('\n') || !elements.length) return
      if (comments.some((comment) => comment.start >= start && comment.end <= end)) return
      const numeric = elements.every((element) => {
        const value =
          element?.type === 'UnaryExpression' &&
          (element.operator === '-' || element.operator === '+')
            ? element.argument
            : element
        return value?.type === 'Literal' && typeof value.value === 'number'
      })
      if (!numeric) return

      const text = `[${content.trim().replace(/\s+/g, ' ')}]`
      if (text.length <= maxArrayWidth) edits.push({ start, end, text })
    },
  }).visit(program)

  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, start) + text + source.slice(end)
  }
  return source
}
