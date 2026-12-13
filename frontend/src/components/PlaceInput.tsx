import { useEffect, useId, useState } from 'react'
import { searchPlaces } from '../api/client'
import type { Place } from '../api/types'

type Props = {
  label: string
  value: Place | null
  onChange: (place: Place | null) => void
  errors?: string[]
}

export function PlaceInput({ label, value, onChange, errors }: Props) {
  const id = useId()
  const [text, setText] = useState(value?.label ?? '')
  const [found, setFound] = useState<Place[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [status, setStatus] = useState<'idle' | 'loading' | 'empty' | 'failed'>('idle')
  const [shownValue, setShownValue] = useState(value)

  // A place set from outside (swap, storm replay) replaces whatever was typed.
  if (value !== shownValue) {
    setShownValue(value)
    if (value) setText(value.label)
  }

  const query = text.trim()
  const searchable = query.length >= 3 && query !== value?.label
  const results = searchable ? found : []
  const state = searchable ? status : 'idle'

  useEffect(() => {
    if (!searchable) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setStatus('loading')
      try {
        const places = await searchPlaces(query, controller.signal)
        setFound(places)
        setActive(0)
        setStatus(places.length ? 'idle' : 'empty')
      } catch {
        if (!controller.signal.aborted) setStatus('failed')
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, searchable])

  function choose(place: Place) {
    onChange(place)
    setText(place.label)
    setOpen(false)
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (results.length ? (i + step + results.length) % results.length : 0))
    } else if (event.key === 'Enter' && open && results[active]) {
      event.preventDefault()
      choose(results[active])
    } else if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  const listId = `${id}-list`
  const showList = open && (results.length > 0 || state !== 'idle')
  const hint =
    state === 'loading' ? 'Searching…' : state === 'empty' ? 'No US places match.' : 'Search is unavailable right now.'

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-muted">
        {label}
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
        aria-invalid={errors ? true : undefined}
        autoComplete="off"
        placeholder="City, address or place"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          if (value) onChange(null)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className="mt-0.5 w-full truncate bg-transparent text-base font-semibold placeholder:font-normal placeholder:text-faint focus:outline-none"
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-2 top-full z-30 mt-1 max-h-64 overflow-auto rounded-xl border border-rule bg-white p-1 shadow-[0_18px_40px_-16px_rgb(16_24_32/0.35)]"
        >
          {results.length > 0
            ? results.map((place, i) => (
                <li
                  key={`${place.label}-${place.lat}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    choose(place)
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm ${i === active ? 'bg-wash' : ''}`}
                >
                  <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-faint" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                    <path d="M8 14.5s4.5-4.2 4.5-7.8a4.5 4.5 0 0 0-9 0c0 3.6 4.5 7.8 4.5 7.8Z" />
                    <circle cx="8" cy="6.7" r="1.6" />
                  </svg>
                  {place.label}
                </li>
              ))
            : state !== 'idle' && <li className="px-2.5 py-2 text-sm text-muted">{hint}</li>}
        </ul>
      )}
      {errors?.map((e) => (
        <p key={e} className="mt-1 text-sm text-stop">
          {e}
        </p>
      ))}
    </div>
  )
}
