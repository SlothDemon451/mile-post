import { createContext, type HTMLAttributes, type KeyboardEvent, useContext, useEffect, useId, useRef, useState } from 'react'
import { DayPicker } from 'react-day-picker'
import { calendarLimits, nextHourAt, timeOptions } from '../lib/departure'
import { formatDeparture } from '../lib/format'
import { MonthPicker } from './MonthPicker'

const TIMES = timeOptions()

const toDate = (ymd: string) => {
  const [year, month, day] = ymd.split('-').map(Number)
  return new Date(year, month - 1, day)
}
const toYmd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const ShowMonths = createContext(() => {})

/** The calendar's "December 2026" caption, as a button that opens the month and year chooser. */
function CaptionButton({ children, ...label }: HTMLAttributes<HTMLSpanElement>) {
  const showMonths = useContext(ShowMonths)
  return (
    <button
      type="button"
      onClick={showMonths}
      className="-ml-1.5 inline-flex items-center gap-1 rounded-lg px-1.5 py-1 hover:bg-wash focus-visible:outline-2"
    >
      <span {...label}>{children}</span>
      <span className="sr-only">, choose month and year</span>
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="m3 6 5 5 5-5" />
      </svg>
    </button>
  )
}

type Props = {
  value: string
  onChange: (local: string) => void
  timeZone?: string
  invalid?: boolean
  describedBy?: string
}

/** Departure as wall-clock time at the origin: a calendar beside a quarter-hour time list. */
export function DepartureField({ value, onChange, timeZone, invalid, describedBy }: Props) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  const [day, time] = value.split('T')
  const [month, setMonth] = useState(() => toDate(day))
  const [view, setView] = useState<'days' | 'months'>('days')
  const limits = calendarLimits(timeZone)

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' })
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function close(local: string) {
    onChange(local)
    setOpen(false)
    trigger.current?.focus()
  }

  function onListKey(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')]
    const current = items.indexOf(document.activeElement as HTMLElement)
    items[Math.min(items.length - 1, Math.max(0, current + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus()
  }

  const focusable = TIMES.some((t) => t.value === time) ? time : TIMES[0].value

  return (
    <div ref={root}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onClick={() => {
          setMonth(toDate(day))
          setView('days')
          setOpen(!open)
        }}
        className="field-row block w-full px-3.5 py-2.5 text-left focus-visible:outline-none"
      >
        <span id={`${id}-label`} className="block text-xs font-semibold text-muted">
          Departure
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-2">
          <span id={`${id}-value`} className="truncate text-[15px] font-semibold">
            {formatDeparture(value)}
          </span>
          <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <rect x="2" y="3" width="12" height="11" rx="2" />
            <path d="M2 7h12M5 1.5v3M11 1.5v3" />
          </svg>
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose the departure date and time"
          className="@container absolute inset-x-0 top-full z-30 mt-2 rounded-xl border border-rule bg-white p-3 shadow-[0_18px_40px_-16px_rgb(16_24_32/0.35)]"
        >
          <div className="grid gap-3 @[370px]:grid-cols-[auto_minmax(0,1fr)]">
            {view === 'months' ? (
              <MonthPicker
                shown={month}
                first={limits.first}
                last={limits.last}
                onPick={(picked) => {
                  setMonth(picked)
                  setView('days')
                }}
              />
            ) : (
              <ShowMonths.Provider value={() => setView('months')}>
                <DayPicker
                  mode="single"
                  required
                  selected={toDate(day)}
                  onSelect={(date) => onChange(`${toYmd(date)}T${time}`)}
                  month={month}
                  onMonthChange={setMonth}
                  startMonth={toDate(limits.first)}
                  endMonth={toDate(limits.last)}
                  disabled={[
                    { before: toDate(limits.first) },
                    { after: toDate(limits.last) },
                    { from: toDate(limits.tooRecent[0]), to: toDate(limits.tooRecent[1]) },
                  ]}
                  showOutsideDays
                  fixedWeeks
                  autoFocus
                  components={{ CaptionLabel: CaptionButton }}
                  className="departure-calendar"
                />
              </ShowMonths.Provider>
            )}
            <ul
              ref={list}
              role="listbox"
              aria-label="Departure time"
              onKeyDown={onListKey}
              className="h-40 overflow-y-auto rounded-lg border border-rule p-1 @[370px]:h-[288px]"
            >
              {TIMES.map((t) => (
                <li
                  key={t.value}
                  role="option"
                  aria-selected={t.value === time}
                  tabIndex={t.value === focusable ? 0 : -1}
                  onClick={() => close(`${day}T${t.value}`)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return
                    e.preventDefault()
                    close(`${day}T${t.value}`)
                  }}
                  className={`cursor-pointer rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                    t.value === time ? 'bg-ink font-semibold text-white' : 'hover:bg-wash'
                  }`}
                >
                  {t.label}
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-rule pt-3">
            <span className="text-xs text-muted">Local time at the origin</span>
            <button
              type="button"
              onClick={() => close(nextHourAt(timeZone))}
              className="rounded-lg border border-rule px-3 py-1.5 text-sm font-semibold hover:bg-wash"
            >
              Next hour
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
