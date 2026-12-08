import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import hs, {
  type ApiResponse,
  type Datastream,
  type LinkedResource,
  type Method,
  type ObservedProperty,
  type ProcessingLevel,
  type Unit,
} from '@hydroserver/client'
import { usePagedList } from '@/composables/usePagedList'
import { parseDatastreamQuery, type DatastreamSort } from '@/utils/datastreamSearch'
import { fetchDatastreamPage } from '@/utils/fetchDatastreamPage'
import { formatTime } from '@/utils/time'

export const DATASTREAM_PAGE_SIZE = 25

/** What a card needs. The related records arrive once a datastream is opened. */
export type SiteDatastream = Datastream & {
  unitName: string
  beginDate: string
  endDate: string
  linkedResources?: LinkedResource[]
  method?: Method
  observedProperty?: ObservedProperty
  processingLevel?: ProcessingLevel
  unit?: Unit
}

type NamedRow = { id: string; name: string }
type Included = {
  units?: Unit[]
  methods?: Method[]
  observedProperties?: ObservedProperty[]
  processingLevels?: ProcessingLevel[]
}

export const SITE_DATASTREAM_FILTERS = [
  {
    key: 'observed-property',
    label: 'Observed property',
    sectionLabel: 'Observed properties',
    field: 'observedPropertyId',
    service: () => hs.observedProperties,
  },
  {
    key: 'unit',
    label: 'Unit',
    sectionLabel: 'Units',
    field: 'unitId',
    service: () => hs.units,
  },
  {
    key: 'method',
    label: 'Method',
    sectionLabel: 'Methods',
    field: 'methodId',
    service: () => hs.methods,
  },
  {
    key: 'processing-level',
    label: 'Processing level',
    sectionLabel: 'Processing levels',
    field: 'processingLevelId',
    service: () => hs.processingLevels,
  },
] as const

export type SiteDatastreamFilterKey =
  (typeof SITE_DATASTREAM_FILTERS)[number]['key']

const sortFields = {
  name: 'name',
  updated: 'phenomenonEndTime',
  observations: 'valueCount',
} as const
const defaultSort: DatastreamSort = { key: 'name', order: 'asc' }

// Matches no record: a filter naming something this site doesn't use.
const NO_MATCH_ID = '00000000-0000-0000-0000-000000000000'

const DETAIL_RELATIONS = 'method,observedProperty,processingLevel,unit'

const withDates = <T extends Datastream>(row: T) => ({
  ...row,
  beginDate: formatTime(row.phenomenonBeginTime),
  endDate: formatTime(row.phenomenonEndTime),
})

const includedOf = (response: ApiResponse<unknown>) =>
  ((response.ok && response.included) || {}) as Included

/**
 * A site's datastreams, shared by its cards and its details view: searched,
 * filtered, sorted, and paged by the server, plus the one that is open.
 */
export function useSiteDatastreams(
  siteId: Ref<string>,
  search: Ref<string>,
  openId: Ref<string>
) {
  // Filter names are loaded once someone reaches for the search or filters.
  const options = ref<Partial<Record<SiteDatastreamFilterKey, NamedRow[]>>>({})
  const optionsState = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  let optionsRequest = 0

  async function loadOptions(force = false) {
    if (
      !force &&
      (optionsState.value === 'loading' || optionsState.value === 'ready')
    )
      return
    const request = ++optionsRequest
    optionsState.value = 'loading'
    try {
      const lists = await Promise.all(
        SITE_DATASTREAM_FILTERS.map(async ({ key, service }) => {
          const list = service().list as (
            params: Record<string, unknown>
          ) => Promise<ApiResponse<NamedRow[]>>
          const response = await list.call(service(), {
            monitoringSiteId: [siteId.value],
            properties: 'id,name',
            sortby: ['name'],
            fetch_all: true,
          })
          if (!response.ok) throw new Error(response.message)
          return [key, response.data] as const
        })
      )
      if (request !== optionsRequest) return
      options.value = Object.fromEntries(lists)
      optionsState.value = 'ready'
    } catch (error) {
      if (request !== optionsRequest) return
      console.error('Error loading datastream filters', error)
      optionsState.value = 'error'
    }
  }

  const optionNames = (key: SiteDatastreamFilterKey) =>
    [
      ...new Set((options.value[key] ?? []).map(({ name }) => name)),
    ].sort((a, b) => a.localeCompare(b))

  const parsedSearch = computed(() =>
    parseDatastreamQuery(
      search.value,
      SITE_DATASTREAM_FILTERS.map(({ key }) => ({
        key,
        values: optionNames(key),
      }))
    )
  )
  const activeSort = computed(() => parsedSearch.value.sort ?? defaultSort)
  const hasFilters = computed(() =>
    SITE_DATASTREAM_FILTERS.some(
      ({ key }) => parsedSearch.value.filters[key].length
    )
  )
  watch(hasFilters, (filtered) => filtered && void loadOptions(), {
    immediate: true,
  })

  // The server filters by id; several records can share one name.
  const idsNamed = (key: SiteDatastreamFilterKey) => {
    const names = parsedSearch.value.filters[key].map((name) =>
      name.toLocaleLowerCase()
    )
    if (!names.length) return undefined
    const ids = (options.value[key] ?? [])
      .filter(({ name }) => names.includes(name.toLocaleLowerCase()))
      .map(({ id }) => id)
      .sort()
    return ids.length ? ids : [NO_MATCH_ID]
  }

  const query = computed(() => ({
    monitoringSiteId: [siteId.value],
    q: parsedSearch.value.text ? [parsedSearch.value.text] : undefined,
    sortby: [
      `${activeSort.value.order === 'desc' ? '-' : ''}${sortFields[activeSort.value.key]}` as const,
    ],
    observedPropertyId: idsNamed('observed-property'),
    unitId: idsNamed('unit'),
    methodId: idsNamed('method'),
    processingLevelId: idsNamed('processing-level'),
  }))

  const { items, total, loading, error, hasMore, loadMore, reload, retry } =
    usePagedList<SiteDatastream, typeof query.value>(
      () => query.value,
      async (pageQuery, range) => {
        // Cards show the unit's name, so it comes along with each page.
        const response = await fetchDatastreamPage(
          { ...pageQuery, include: ['unit'] },
          range
        )
        if (!response.ok) return response as ApiResponse<SiteDatastream[]>
        const units = new Map(
          includedOf(response).units?.map((unit) => [unit.id, unit.name])
        )
        return {
          ...response,
          data: response.data.map((row) => ({
            ...withDates(row),
            unitName: units.get(row.unitId) ?? '',
          })),
        }
      },
      // Until the names are known, a filter can't be turned into ids.
      () => !hasFilters.value || optionsState.value === 'ready',
      DATASTREAM_PAGE_SIZE
    )

  const siteTotal = ref<number | null>(null)
  watch(total, (count) => {
    if (count !== null && !hasFilters.value && !parsedSearch.value.text)
      siteTotal.value = count
  })

  // Starts from the row already on screen, then adds the related records.
  const open = shallowRef<SiteDatastream | null>(null)
  const openState = ref<'idle' | 'loading' | 'ready' | 'missing' | 'error'>(
    'idle'
  )

  async function fetchDetails(id: string): Promise<SiteDatastream | null> {
    const response = await hs.datastreams.get(id, { include: DETAIL_RELATIONS })
    if (!response.ok) {
      if ([403, 404, 422].includes(response.status)) return null
      throw new Error(response.message)
    }
    const row = response.data
    if (row.monitoringSiteId !== siteId.value) return null
    const included = includedOf(response)
    const find = <T extends { id: string }>(rows: T[] | undefined, id: string) =>
      rows?.find((item) => item.id === id)
    const unit = find(included.units, row.unitId)
    return {
      ...withDates(row),
      unit,
      unitName: unit?.name ?? '',
      method: find(included.methods, row.methodId),
      observedProperty: find(
        included.observedProperties,
        row.observedPropertyId
      ),
      processingLevel: find(included.processingLevels, row.processingLevelId),
    }
  }

  async function loadOpen(id: string) {
    openState.value = 'loading'
    try {
      const details = await fetchDetails(id)
      if (openId.value !== id) return
      open.value = details
      openState.value = details ? 'ready' : 'missing'
    } catch (error) {
      if (openId.value !== id) return
      console.error('Error loading datastream details', error)
      openState.value = 'error'
    }
  }

  watch(
    openId,
    (id) => {
      open.value = items.value.find((item) => item.id === id) ?? null
      if (id) void loadOpen(id)
      else openState.value = 'idle'
    },
    { immediate: true, flush: 'sync' }
  )

  /** Apply a change to the card and the open details alike. */
  function update(id: string, changes: Partial<Datastream> | Partial<SiteDatastream>) {
    const merge = (row: SiteDatastream) =>
      withDates({ ...row, ...changes } as SiteDatastream)
    items.value = items.value.map((item) => (item.id === id ? merge(item) : item))
    if (open.value?.id === id) open.value = merge(open.value)
  }

  /** Re-read a datastream and restart paging if its position or membership changed. */
  async function refresh(id: string, { reloadList = false } = {}) {
    if (reloadList) {
      await Promise.all([
        reload(),
        openId.value === id ? loadOpen(id) : undefined,
      ])
      return
    }
    const details = await fetchDetails(id).catch(() => null)
    if (details) update(id, details)
  }

  function remove(id: string) {
    const before = items.value.length
    items.value = items.value.filter((item) => item.id !== id)
    if (total.value !== null && items.value.length < before) total.value--
    if (siteTotal.value !== null) siteTotal.value--
  }

  async function added() {
    if (siteTotal.value !== null) siteTotal.value++
    if (optionsState.value === 'ready') void loadOptions(true)
    await reload()
  }

  return {
    items,
    total,
    siteTotal,
    loading,
    error,
    hasMore,
    loadMore,
    reloadList: reload,
    retry,
    parsedSearch,
    hasFilters,
    activeSort,
    optionNames,
    optionsState,
    loadOptions,
    open,
    openState,
    reloadOpen: () => loadOpen(openId.value),
    update,
    refresh,
    remove,
    added,
  }
}
