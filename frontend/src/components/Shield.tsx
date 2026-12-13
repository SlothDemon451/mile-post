/** Road number drawn as the sign a driver would see: interstate, US route or other. */
export function Shield({ road, size = 28 }: { road: string; size?: number }) {
  const interstate = road.match(/^I-?(\d+\w?)$/i)
  const us = road.match(/^US-?(\d+\w?)$/i)
  const number = interstate?.[1] ?? us?.[1]
  const box = { width: size, height: size }

  if (interstate && number) {
    return (
      <svg viewBox="0 0 26 26" style={box} className="shrink-0" role="img" aria-label={`Interstate ${number}`}>
        <path d="M2 4.5Q13 1 24 4.5V13Q24 20.5 13 25 2 20.5 2 13Z" fill="#fff" />
        <path d="M3.2 5.4Q13 2.4 22.8 5.4V8.5H3.2Z" fill="var(--color-shield-red)" />
        <path d="M3.2 9.5H22.8V13Q22.8 19.6 13 23.7 3.2 19.6 3.2 13Z" fill="var(--color-shield)" />
        <text x="13" y="19.2" textAnchor="middle" fill="#fff" fontSize={number.length > 2 ? 7.5 : 9} fontWeight="800">
          {number}
        </text>
      </svg>
    )
  }

  if (us && number) {
    return (
      <svg viewBox="0 0 26 26" style={box} className="shrink-0" role="img" aria-label={`US Route ${number}`}>
        <path d="M3 2H23Q22 5.5 24 8.5V13Q24 21 13 25 2 21 2 13V8.5Q4 5.5 3 2Z" fill="#fff" stroke="var(--color-ink)" strokeWidth="1.4" />
        <text x="13" y="17" textAnchor="middle" fill="var(--color-ink)" fontSize={number.length > 2 ? 8 : 10} fontWeight="800">
          {number}
        </text>
      </svg>
    )
  }

  return (
    <span className="inline-flex h-6 items-center rounded border border-ink/70 bg-white px-1.5 text-xs font-extrabold text-ink">
      {road}
    </span>
  )
}
