import { apiMethods } from '../apiMethods'
import type { HydroServer } from '../HydroServer'
import { ApiResponse } from '../responseInterceptor'

export type ApiTypes = {
  SummaryResponse: unknown
  DetailResponse: unknown
  PostBody: unknown
  PatchBody: unknown
  DeleteBody: unknown
  QueryParameters: Record<string, unknown>
}

export type ApiContract = {
  route: string
  writableKeys: readonly string[]
  __types: ApiTypes
}

export type QueryParamsOf<C extends ApiContract> =
  C['__types']['QueryParameters']
export type WritableKeysOf<C extends ApiContract> = C['writableKeys']

export type ServiceClass<C extends ApiContract, M extends { id: string }> = {
  new (client: HydroServer): HydroServerBaseService<C, M>
  route: string
  writableKeys: string[]
  Model: new () => M
}

export type PatchBody<M extends { id: string }> = Partial<M> & Pick<M, 'id'>

export abstract class HydroServerBaseService<
  C extends ApiContract,
  M extends { id: string }
> {
  protected _client: HydroServer
  protected _route: string
  protected _writableKeys: readonly string[]
  private _ModelCtor: new () => M

  constructor(client: HydroServer) {
    this._client = client
    const ctor = this.constructor as ServiceClass<C, M>
    this._route = `${this.getBaseUrl()}/${ctor.route}`
    this._writableKeys = (ctor.writableKeys ?? []) as readonly string[]
    this._ModelCtor = ctor.Model
  }

  /**  Not all resources are at api/ogc/ so provide this function to allow a service to override  */
  protected getBaseUrl(): string {
    return this._client.baseRoute
  }

  /** Collection root (the route without its trailing `/items`), for collection-level endpoints such as tag keys. */
  protected get _collectionRoute(): string {
    return this._route.replace(/\/items$/, '')
  }
  async list(
    params: Partial<QueryParamsOf<C>> & {
      fetch_all?: boolean
    } = {} as Partial<QueryParamsOf<C>>
  ): Promise<ApiResponse<M[]>> {
    const { fetch_all, ...query } = params
    const url = this.withQuery(this._route, query)
    return fetch_all
      ? apiMethods.paginatedFetch<M[]>(url)
      : apiMethods.fetch<M[]>(url)
  }

  async listItems(
    params?: Partial<QueryParamsOf<C>> & { fetch_all?: boolean }
  ) {
    const res = await this.list(params)
    return res.ok ? res.data : []
  }

  async listAllItems(params?: Partial<QueryParamsOf<C>>) {
    return this.listItems({ ...params, fetch_all: true })
  }

  get = async (
    id: string,
    params?: Record<string, unknown>
  ): Promise<ApiResponse<M>> =>
    await apiMethods.fetch<M>(this.withQuery(`${this._route}/${id}`, params))

  getItem = async (id: string, params?: Record<string, unknown>) => {
    const res = await this.get(id, params)
    return res.ok ? res.data : null
  }

  /** Create the item, then read it back with `params` (the same params `get` takes). */
  create = async (
    body: M,
    params?: Record<string, unknown>
  ): Promise<ApiResponse<M>> => {
    const res = await apiMethods.post<{ id: string }>(
      this._route,
      this.serialize(body)
    )
    if (!res.ok) return res as ApiResponse<M>
    return this.get(res.data.id, params)
  }

  createItem = async (
    body: M,
    params?: Record<string, unknown>
  ): Promise<M | null> => {
    const res = await this.create(body, params)
    return res.ok ? res.data : null
  }

  /** Apply the patch and return its response without fetching the item. */
  patch = (
    body: PatchBody<M>,
    originalBody?: PatchBody<M>
  ): Promise<ApiResponse<null>> =>
    apiMethods.patch<null>(
      `${this._route}/${body.id}`,
      body,
      originalBody ?? null
    )

  update = async (
    body: PatchBody<M>,
    originalBody?: PatchBody<M>
  ): Promise<ApiResponse<M>> => {
    const res = await this.patch(body, originalBody)
    if (!res.ok) return res as ApiResponse<M>
    return this.get(body.id)
  }

  updateItem = async (
    body: PatchBody<M>,
    originalBody?: PatchBody<M>
  ): Promise<M | null> => {
    const res = await this.update(body, originalBody)
    return res.ok ? res.data : null
  }

  delete = async (id: string) => apiMethods.delete(`${this._route}/${id}`)

  protected withQuery(base: string, params?: Record<string, unknown>): string {
    if (!params || Object.keys(params).length === 0) return base
    const url = new URL(base, globalThis.location?.origin ?? undefined)
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined) continue
      if (Array.isArray(value)) {
        for (const entry of value) {
          if (entry === undefined) continue
          url.searchParams.append(key, String(entry))
        }
        continue
      }
      url.searchParams.set(key, String(value))
    }
    return url.toString()
  }

  protected serialize(body: M): unknown {
    if (!body || typeof body !== 'object') return body ?? {}

    const serialized = { ...(body as Record<string, unknown>) }
    if (serialized.id === '' || serialized.id == null) {
      delete serialized.id
    }

    return serialized
  }

  protected deserialize(model: M): M {
    const m = new this._ModelCtor()
    Object.assign(m, model)
    return m
  }
}
