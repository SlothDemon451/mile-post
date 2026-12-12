import { describe, expect, it } from 'vitest'
import { readNdjson } from './ndjson'

function responseFrom(chunks: string[]) {
  const encoder = new TextEncoder()
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(body)
}

async function collect(chunks: string[]) {
  const messages: unknown[] = []
  await readNdjson(responseFrom(chunks), (m) => messages.push(m))
  return messages
}

describe('readNdjson', () => {
  it('joins a line split across chunks', async () => {
    expect(await collect(['{"type":', '"rou', 'tes"}\n'])).toEqual([{ type: 'routes' }])
  })

  it('splits two lines in one chunk', async () => {
    expect(await collect(['{"a":1}\n{"b":2}\n'])).toEqual([{ a: 1 }, { b: 2 }])
  })

  it('keeps a final line without a newline', async () => {
    expect(await collect(['{"a":1}\n{"b"', ':2}'])).toEqual([{ a: 1 }, { b: 2 }])
  })

  it('decodes multi-byte characters split across chunks', async () => {
    const bytes = new TextEncoder().encode('{"label":"Peña"}\n')
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, 13))
        controller.enqueue(bytes.slice(13))
        controller.close()
      },
    })
    const messages: unknown[] = []
    await readNdjson(new Response(body), (m) => messages.push(m))
    expect(messages).toEqual([{ label: 'Peña' }])
  })
})
