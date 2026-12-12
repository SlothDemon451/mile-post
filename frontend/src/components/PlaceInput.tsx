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
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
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
        className="w-full rounded-md border border-rule bg-white px-3 py-2 text-[15px] placeholder:text-muted/70 focus:border-ink"
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border border-rule bg-white py-1 shadow-lg"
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
                  className={`cursor-pointer px-3 py-2 text-sm ${i === active ? 'bg-wash' : ''}`}
                >
                  {place.label}
                </li>
              ))
            : state !== 'idle' && <li className="px-3 py-2 text-sm text-muted">{hint}</li>}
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
