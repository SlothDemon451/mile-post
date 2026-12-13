import { useState } from 'react'
import { openMonths } from '../lib/departure'

const NAMES = Array.from({ length: 12 }, (_, m) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(Date.UTC(2000, m, 1)),
)
const STEP =
  'grid h-8 w-8 place-items-center rounded-lg hover:bg-wash disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2'

type Props = {
  shown: Date
  first: string
  last: string
  onPick: (month: Date) => void
}

function Chevron({ back }: { back?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d={back ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} />
    </svg>
  )
}

/** Year stepper over a grid of months; stands in for the day grid until a month is picked. */
export function MonthPicker({ shown, first, last, onPick }: Props) {
  const [year, setYear] = useState(shown.getFullYear())
  const open = openMonths(year, first, last)
  const isShown = (m: number) => year === shown.getFullYear() && m === shown.getMonth()

  return (
    <div className="w-[252px]">
      <div className="flex items-center justify-between pb-2">
        <button
          type="button"
          aria-label="Previous year"
          disabled={year <= Number(first.slice(0, 4))}
          onClick={() => setYear(year - 1)}
          className={STEP}
        >
          <Chevron back />
        </button>
        <span aria-live="polite" className="text-[15px] font-bold">
          {year}
        </span>
        <button
          type="button"
          aria-label="Next year"
          disabled={year >= Number(last.slice(0, 4))}
          onClick={() => setYear(year + 1)}
          className={STEP}
        >
          <Chevron />
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {NAMES.map((name, m) => (
          <button
            key={name}
            type="button"
            disabled={!open[m]}
            aria-current={isShown(m) ? 'date' : undefined}
            autoFocus={isShown(m)}
            onClick={() => onPick(new Date(year, m, 1))}
            className="h-14 rounded-lg text-sm font-semibold hover:bg-wash focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:text-muted/40 disabled:hover:bg-transparent aria-[current=date]:bg-ink aria-[current=date]:text-white"
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}
