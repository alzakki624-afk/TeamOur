// Keep the select as the form control. Only its open menu needs the browser's top layer.
function openList(select: HTMLSelectElement, onClose: () => void) {
  const dialog = select.closest('dialog[open]')
  const list = document.createElement('div')
  list.className = 'choice-list'
  list.popover = 'manual'
  list.tabIndex = -1
  list.role = 'listbox'
  const labelledBy = select.getAttribute('aria-labelledby')
  const label = select.labels?.[0]?.cloneNode(true) as HTMLElement | undefined
  label?.querySelector('select')?.remove()
  if (labelledBy) list.setAttribute('aria-labelledby', labelledBy)
  else list.ariaLabel = select.ariaLabel || label?.textContent?.trim() || 'Pilih opsi'

  const items: { option: HTMLOptionElement; row: HTMLElement }[] = []
  let currentGroup: HTMLOptGroupElement | null = null
  let section = list
  for (const option of select.options) {
    if (option.closest('[hidden]')) continue
    const parent = option.closest('optgroup')
    if (parent !== currentGroup) {
      currentGroup = parent
      section = list
      if (parent) {
        section = document.createElement('div')
        section.role = 'group'
        section.ariaLabel = parent.label
        list.append(section)
      }
    }
    const row = document.createElement('div')
    row.role = 'option'
    row.id = 'teamour-option-' + option.index
    row.textContent = option.label
    if (option.dataset.face) row.dataset.face = option.dataset.face
    row.ariaSelected = String(option.selected)
    if (option.matches(':disabled')) row.ariaDisabled = 'true'
    else items.push({ option, row })
    section.append(row)
  }

  const listeners = new AbortController()
  const { signal } = listeners
  const observer = new MutationObserver(() => close())
  const visibility = new IntersectionObserver(([entry]) => {
    if (!signal.aborted && entry && !entry.isIntersecting) close(false)
  })
  let current = Math.max(
    0,
    items.findIndex(({ option }) => option.selected),
  )
  function close(restoreFocus = true) {
    listeners.abort()
    observer.disconnect()
    visibility.disconnect()
    list.remove()
    select.removeAttribute('aria-expanded')
    onClose()
    if (restoreFocus && select.isConnected) select.focus({ preventScroll: true })
  }
  function choose(index: number) {
    const chosen = items[index]?.option
    if (!chosen || chosen.matches(':disabled')) return
    close()
    if (chosen.selected || !select.isConnected || select.matches(':disabled')) return
    select.selectedIndex = chosen.index
    select.dispatchEvent(new Event('input', { bubbles: true }))
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  function highlight(index: number) {
    const item = items[index]
    if (!item) return
    delete items[current].row.dataset.cursor
    current = index
    const { row } = item
    row.dataset.cursor = ''
    list.setAttribute('aria-activedescendant', row.id)
    const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top
    if (top < 6) list.scrollTop += top - 6
    else if (top + row.offsetHeight > list.clientHeight - 6)
      list.scrollTop += top + row.offsetHeight - list.clientHeight + 6
  }
  let prefix = ''
  let lastKey = 0
  list.addEventListener('keydown', (event) => {
    if (event.isComposing || event.ctrlKey || event.metaKey) return
    const key = event.key
    if (key === 'Tab') return close()
    event.stopPropagation()
    event.preventDefault()
    if (key === 'Escape' || (key === 'ArrowUp' && event.altKey)) return close()
    if (key === 'Enter' || key === ' ') return choose(current)
    const last = items.length - 1
    if (key === 'Home') highlight(0)
    else if (key === 'End') highlight(last)
    else if (key === 'ArrowUp') highlight(Math.max(0, current - 1))
    else if (key === 'ArrowDown') highlight(Math.min(last, current + 1))
    else if (key === 'PageDown') highlight(Math.min(last, current + 5))
    else if (key === 'PageUp') highlight(Math.max(0, current - 5))
    else if (key.length === 1 && !event.altKey) {
      const letter = key.toLocaleLowerCase()
      prefix = event.timeStamp - lastKey < 650 && prefix !== letter ? prefix + letter : letter
      lastKey = event.timeStamp
      const start = current + (prefix.length === 1 ? 1 : 0)
      for (let i = 0; i < items.length; i++) {
        const j = (start + i) % items.length
        if (items[j].option.label.toLocaleLowerCase().startsWith(prefix)) return highlight(j)
      }
    }
  })
  list.addEventListener('click', (event) => choose(items.findIndex(({ row }) => row === event.target)))
  const outside = (event: Event) => {
    if (event.target !== select && !list.contains(event.target as Node)) close(false)
  }
  document.addEventListener('pointerdown', outside, { capture: true, signal })
  document.addEventListener('focusin', outside, { capture: true, signal })
  document.addEventListener(
    'scroll',
    (event) => {
      if (event.target !== list && (event.target as Node).contains(select)) position()
    },
    { capture: true, signal },
  )
  window.addEventListener('blur', () => close(false), { signal })
  window.addEventListener('resize', position, { signal })
  window.visualViewport?.addEventListener('resize', position, { signal })
  window.visualViewport?.addEventListener('scroll', position, { signal })
  window.addEventListener('hashchange', () => close(false), { signal })
  dialog?.addEventListener('close', () => close(false), { signal })
  visibility.observe(select)
  observer.observe(select, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['disabled', 'hidden', 'value'],
  })

  // A scroll queued before opening can arrive after the first click.
  function position() {
    const view = window.visualViewport
    const bounds = dialog?.getBoundingClientRect()
    const rect = select.getBoundingClientRect()
    const x = view?.offsetLeft ?? 0
    const y = view?.offsetTop ?? 0
    const left = Math.max(bounds?.left ?? 0, x) + 8
    const right = Math.min(bounds?.right ?? Infinity, x + (view?.width ?? innerWidth)) - 8
    const top = y + 8
    const bottom = y + (view?.height ?? innerHeight) - 8
    if (
      !select.isConnected ||
      rect.bottom <= top ||
      rect.top >= bottom ||
      rect.left >= right ||
      rect.right <= left
    ) {
      close(false)
      return
    }
    const below = bottom - rect.bottom - 6
    const above = rect.top - top - 6
    list.style.maxWidth = `min(24rem, ${right - left}px)`
    list.style.minWidth = `min(24rem, ${Math.min(Math.max(172, rect.width), right - left)}px)`
    list.style.maxHeight = `min(clamp(274px, 19.5rem, 300px), ${Math.min(bottom - top, Math.max(96, above, below))}px)`
    const { width, height } = list.getBoundingClientRect()
    const start = below >= height || below >= above ? rect.bottom + 6 : rect.top - height - 6
    list.style.left = Math.max(left, Math.min(rect.left, right - width)) + 'px'
    list.style.top = Math.max(top, Math.min(start, bottom - height)) + 'px'
  }
  ;(dialog ?? document.body).append(list)
  list.showPopover()
  position()
  if (signal.aborted) return
  select.setAttribute('aria-expanded', 'true')
  highlight(current)
  list.focus({ preventScroll: true })
  return { select, close }
}

export function installDropdowns() {
  const controller = new AbortController()
  const options = { capture: true, signal: controller.signal }
  let active: ReturnType<typeof openList> | undefined
  const eligible = (target: EventTarget | null): target is HTMLSelectElement =>
    target instanceof HTMLSelectElement &&
    !target.multiple &&
    target.size <= 1 &&
    !target.matches(':disabled') &&
    target.options.length > 0 &&
    'showPopover' in HTMLElement.prototype &&
    !matchMedia('(forced-colors: active)').matches
  const toggle = (select: HTMLSelectElement) => {
    if (active?.select === select) return active.close()
    active?.close(false)
    active = openList(select, () => {
      active = undefined
    })
  }
  document.addEventListener(
    'mousedown',
    (event) => {
      if (event.button === 0 && eligible(event.target)) event.preventDefault()
    },
    options,
  )
  document.addEventListener(
    'click',
    (event) => {
      if (!eligible(event.target)) return
      event.preventDefault()
      toggle(event.target)
    },
    options,
  )
  document.addEventListener(
    'keydown',
    (event) => {
      if (!eligible(event.target) || event.isComposing || event.ctrlKey || event.metaKey) return
      if (['Enter', ' ', 'F4'].includes(event.key) || (event.altKey && event.key === 'ArrowDown')) {
        event.preventDefault()
        toggle(event.target)
      }
    },
    options,
  )
  return () => {
    controller.abort()
    active?.close(false)
  }
}
