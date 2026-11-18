// Accessible name of a form control, from aria-label, aria-labelledby or a
// <label for>. Enough for the fields the app renders; not a full ARIA algorithm.
export function accessibleName(el: Element): string {
  const root = el.getRootNode() as ParentNode
  const byAttr = (selector: string) => root.querySelector(selector)
  const text = (node: Element | null) =>
    (node?.textContent ?? '').replace(/\s+/g, ' ').trim()

  const ariaLabel = el.getAttribute('aria-label')
  if (ariaLabel) return ariaLabel.trim()

  const labelledBy = el.getAttribute('aria-labelledby')
  if (labelledBy) {
    return labelledBy
      .split(/\s+/)
      .map((id) => text(byAttr(`[id="${id}"]`)))
      .join(' ')
      .trim()
  }

  if (el.id) return text(byAttr(`label[for="${el.id}"]`))
  return ''
}
