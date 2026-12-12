/** Calls `onMessage` with each JSON line of a streamed response as it arrives. */
export async function readNdjson(res: Response, onMessage: (message: unknown) => void) {
  if (!res.body) throw new Error('The response has no body.')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  for (;;) {
    const { done, value } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (line.trim()) onMessage(JSON.parse(line))
    }
    if (done) break
  }
  if (buffer.trim()) onMessage(JSON.parse(buffer))
}
