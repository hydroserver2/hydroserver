import { onScopeDispose, ref, shallowRef } from 'vue'
import type { ApiResponse, LinkedResource } from '@hydroserver/client'

/**
 * Steps through photos one at a time, requesting each photo only when it is
 * shown. Photos already seen are kept, so going back makes no request.
 */
export function usePhotoPager<Q>(
  fetchPage: (
    query: Q,
    page: { offset: number; limit: number }
  ) => Promise<ApiResponse<LinkedResource[]>>,
  initialQuery: Q
) {
  const photo = shallowRef<LinkedResource | null>(null)
  const index = ref(0)
  const total = ref(0)
  const loading = ref(false)
  const error = ref(false)
  const seen = new Map<number, LinkedResource>()
  let query = initialQuery
  // Where the user has stepped to. Runs ahead of `index` while a photo loads.
  let target = 0
  let generation = 0

  function reset() {
    generation++
    seen.clear()
    loading.value = false
    error.value = false
  }

  async function load(position: number): Promise<void> {
    const current = ++generation
    target = position
    error.value = false
    const known = seen.get(position)
    if (known) {
      photo.value = known
      index.value = position
      loading.value = false
      return
    }

    loading.value = true
    try {
      const res = await fetchPage(query, { offset: position, limit: 1 })
      if (current !== generation) return
      if (!res.ok) throw new Error(res.message)
      const [found] = res.data
      const matched = res.meta?.numberMatched
      total.value =
        typeof matched === 'number' ? matched : found ? position + 1 : 0
      if (found) {
        seen.set(position, found)
        photo.value = found
        index.value = position
      } else if (position > 0 && total.value > 0) {
        // Photos were removed since the total was read.
        await load(Math.min(position, total.value) - 1)
      } else {
        photo.value = null
        index.value = 0
        total.value = 0
      }
    } catch {
      if (current !== generation) return
      target = index.value
      error.value = true
    } finally {
      if (current === generation) loading.value = false
    }
  }

  function step(delta: number) {
    if (total.value < 2) return Promise.resolve()
    return load((target + delta + total.value) % total.value)
  }

  /** Re-read the current photo after photos were added, edited, or removed. */
  function refresh() {
    reset()
    return load(index.value)
  }

  /** Show a photo we already have; its neighbors load on demand. */
  function open(
    newQuery: Q,
    position: number,
    current: LinkedResource,
    count?: number
  ) {
    reset()
    query = newQuery
    target = position
    index.value = position
    photo.value = current
    total.value = count ?? 0
    // Without a count, the first request for this position supplies it.
    if (count === undefined) return load(position)
    seen.set(position, current)
    return Promise.resolve()
  }

  onScopeDispose(() => generation++)

  return { photo, index, total, loading, error, step, refresh, open }
}
