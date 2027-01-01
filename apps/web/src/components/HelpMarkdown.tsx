import type { ReactNode } from 'react'

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0

  while ((match = pattern.exec(text))) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith('**')) {
      nodes.push(
        <strong key={key++} style={{ fontWeight: 700, color: '#0f172a' }}>
          {token.slice(2, -2)}
        </strong>
      )
    } else if (token.startsWith('`')) {
      nodes.push(
        <code
          key={key++}
          style={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 12,
            background: '#f3f4f6',
            padding: '1px 5px',
            borderRadius: 4
          }}
        >
          {token.slice(1, -1)}
        </code>
      )
    } else {
      nodes.push(
        <em key={key++} style={{ fontStyle: 'italic' }}>
          {token.slice(1, -1)}
        </em>
      )
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex))
  return nodes
}

export function HelpMarkdown({ text }: { text: string }) {
  const lines = text.split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (!line.trim()) {
      blocks.push(<div key={`sp-${i}`} style={{ height: 8 }} />)
      i += 1
      continue
    }

    if (line.trim() === '---') {
      blocks.push(<hr key={`hr-${i}`} style={{ border: 'none', borderTop: '1px solid #e5e7eb', margin: '12px 0' }} />)
      i += 1
      continue
    }

    if (line.startsWith('### ')) {
      blocks.push(
        <div key={`h3-${i}`} style={{ fontWeight: 700, color: '#0f172a', marginTop: 12, marginBottom: 4, fontSize: 14 }}>
          {renderInline(line.slice(4))}
        </div>
      )
      i += 1
      continue
    }

    if (line.startsWith('#### ')) {
      blocks.push(
        <div key={`h4-${i}`} style={{ fontWeight: 600, color: '#111827', marginTop: 10, marginBottom: 4, fontSize: 13 }}>
          {renderInline(line.slice(5))}
        </div>
      )
      i += 1
      continue
    }

    if (line.startsWith('> ')) {
      blocks.push(
        <div
          key={`q-${i}`}
          style={{
            fontSize: 13,
            color: '#4b5563',
            background: '#f8fafc',
            borderLeft: '3px solid #c4b5fd',
            padding: '6px 10px',
            marginBottom: 8
          }}
        >
          {renderInline(line.slice(2))}
        </div>
      )
      i += 1
      continue
    }

    if (line.includes('|')) {
      const rows: string[][] = []
      while (i < lines.length && lines[i].includes('|')) {
        const current = lines[i]
        if (!/^\s*\|?\s*:?-{3,}/.test(current.replace(/\|/g, ''))) {
          rows.push(
            current
              .split('|')
              .map((cell) => cell.trim())
              .filter((cell, index, all) => !(index === 0 && cell === '') && !(index === all.length - 1 && cell === ''))
          )
        }
        i += 1
      }
      blocks.push(
        <div key={`tbl-${i}`} style={{ marginBottom: 8 }}>
          {rows.map((cells, rowIndex) => (
            <div key={rowIndex} style={{ display: 'flex', gap: 8, marginBottom: 2 }}>
              {cells.map((cell, cellIndex) => (
                <div
                  key={cellIndex}
                  style={{
                    flex: 1,
                    fontSize: 12,
                    padding: '2px 8px',
                    background: rowIndex === 0 || cellIndex === 0 ? '#f8faff' : 'white',
                    border: '1px solid #e5e7eb',
                    borderRadius: 4,
                    fontWeight: rowIndex === 0 ? 600 : 400
                  }}
                >
                  {renderInline(cell)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )
      continue
    }

    if (line.startsWith('- ') || /^\d+\.\s/.test(line)) {
      blocks.push(
        <div key={`li-${i}`} style={{ paddingLeft: 16, marginBottom: 2, fontSize: 13, color: '#374151' }}>
          {renderInline(line)}
        </div>
      )
      i += 1
      continue
    }

    blocks.push(
      <div key={`p-${i}`} style={{ fontSize: 13, color: '#374151', marginBottom: 2 }}>
        {renderInline(line)}
      </div>
    )
    i += 1
  }

  return <>{blocks}</>
}
