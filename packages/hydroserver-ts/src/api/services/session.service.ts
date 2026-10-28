import {
  UserManager,
  WebStorageStateStore,
  type User as OidcUser,
} from 'oidc-client-ts'
import type { HydroServer } from '../HydroServer'

const EXPIRING_SOON_SECONDS = 60

type SigninState = {
  returnTo?: string
}

function isBrowser() {
  return typeof window !== 'undefined'
}

function removeHydroServerStorage() {
  if (!isBrowser()) return

  for (const store of [window.localStorage, window.sessionStorage]) {
    for (const key of Object.keys(store)) {
      if (key.startsWith('hydroserver:')) {
        store.removeItem(key)
      }
    }
  }
}

export class SessionService {
  private readonly _client: HydroServer
  private _manager: UserManager | null = null
  private _user: OidcUser | null = null
  private _externalToken: string | null = null
  private _eventsBound = false

  constructor(client: HydroServer) {
    this._client = client
  }

  /**
   * The sign-up URL with a return destination for the calling application.
   * Supply a path or an app-relative URL to control the auth shell's
   * “Go back” link.
   */
  getAccountSignupUrl(returnTo = this.getCurrentPath()): string {
    return this.getAccountUrl('/accounts/signup/', returnTo)
  }

  /**
   * The profile URL with a return destination for the calling application.
   * Supply a path or an app-relative URL to control the auth shell's
   * “Go back” link.
   */
  getAccountProfileUrl(returnTo = this.getCurrentPath()): string {
    return this.getAccountUrl('/accounts/profile/', returnTo)
  }

  /**
   * The session sign-in page with a return destination. For signing in
   * without leaving the current page, for example in a new tab after the
   * session expired.
   */
  getAccountLoginUrl(returnTo = this.getCurrentPath()): string {
    return this.getAccountUrl('/accounts/login/', returnTo)
  }

  /** @deprecated Use getAccountSignupUrl() to choose a return destination. */
  get accountSignupUrl(): string {
    return this.getAccountSignupUrl()
  }

  /** @deprecated Use getAccountProfileUrl() to choose a return destination. */
  get accountProfileUrl(): string {
    return this.getAccountProfileUrl()
  }

  get isAuthenticated(): boolean {
    if (this._client.authMode === 'session') {
      return this._client.user.isAuthenticated
    }
    if (this._client.authMode === 'token') {
      return this._externalToken !== null
    }
    return Boolean(this._user?.access_token && !this._user.expired)
  }

  get accessToken(): string | null {
    if (this._client.authMode === 'token') return this._externalToken
    return this.isAuthenticated ? this._user!.access_token : null
  }

  async initialize(): Promise<void> {
    if (this._client.authMode === 'token') {
      await this.getAccessToken()
      return
    }
    if (!this._client.oidc || !isBrowser()) return

    const manager = this.getManager()
    let user = await manager.getUser()
    if (this.isExpiredOrExpiring(user)) {
      user = await this.tryRefreshUser(manager)
    }
    if (!user || user.expired) {
      await manager.removeUser()
      this.setUser(null)
      return
    }
    this.setUser(user)
  }

  async login(returnTo = this.getCurrentPath()): Promise<void> {
    this.assertNotTokenMode()
    if (!this._client.oidc) {
      if (!isBrowser()) return
      window.location.assign(this.getAccountLoginUrl(returnTo))
      return
    }

    const manager = this.getManager()
    await manager.signinRedirect({
      state: { returnTo },
    })
  }

  async completeLogin(callbackUrl = this.getCurrentUrl()): Promise<string> {
    const manager = this.getManager()
    const user = await manager.signinRedirectCallback(callbackUrl)
    this.setUser(user)

    const returnTo = (user.state as SigninState | undefined)?.returnTo
    return typeof returnTo === 'string' && returnTo.startsWith('/')
      ? returnTo
      : '/'
  }

  async logout(returnTo = '/'): Promise<void> {
    this.assertNotTokenMode()
    if (!this._client.oidc) {
      if (!isBrowser()) return
      removeHydroServerStorage()
      window.location.assign(this.getAccountUrl('/accounts/logout/', returnTo))
      return
    }

    const manager = this.getManager()
    await manager.removeUser()
    this.setUser(null)
    removeHydroServerStorage()

    try {
      await manager.signoutRedirect({
        post_logout_redirect_uri: this._client.resolveAppUrl(returnTo),
      })
    } catch (error) {
      console.warn(
        'OIDC sign-out redirect failed, falling back to local logout.',
        error
      )
      if (isBrowser()) {
        window.location.assign(this._client.resolveAppUrl(returnTo))
      }
    }
  }

  async getAccessToken(): Promise<string | null> {
    if (this._client.authMode === 'token') {
      this._externalToken =
        (await this._client.accessTokenProvider!().catch(() => null)) ?? null
      return this._externalToken
    }

    if (!this._client.oidc || !isBrowser()) return null

    const manager = this.getManager()
    let user = this._user ?? (await manager.getUser())
    if (!user) {
      this.setUser(null)
      return null
    }

    if (this.isExpiredOrExpiring(user)) {
      user = await this.tryRefreshUser(manager)
    } else {
      this.setUser(user)
    }

    return user && !user.expired ? user.access_token : null
  }

  checkExpiration(): void {
    if (!this._client.oidc || !this._user) return
    if (!this.isExpiredOrExpiring(this._user)) return
    void this.getAccessToken()
  }

  private assertNotTokenMode(): void {
    if (this._client.authMode === 'token') {
      throw new Error(
        'Sign-in and sign-out are managed by the host app when `accessTokenProvider` is set.'
      )
    }
  }

  private getManager(): UserManager {
    if (!this._client.oidc) {
      throw new Error(
        'OIDC session management requires the client to be constructed with `oidc` options.'
      )
    }
    if (!isBrowser()) {
      throw new Error('OIDC session management requires a browser environment.')
    }

    if (!this._manager) {
      this._manager = new UserManager({
        authority: this._client.resolvedHost,
        client_id: this._client.oidc.clientId,
        redirect_uri: this._client.resolveAppUrl(
          this._client.oidc.redirectPath
        ),
        post_logout_redirect_uri: this._client.resolveAppUrl(
          this._client.oidc.postLogoutRedirectPath
        ),
        response_type: 'code',
        scope: this._client.oidc.scope,
        loadUserInfo: true,
        automaticSilentRenew: false,
        userStore: new WebStorageStateStore({ store: window.localStorage }),
      })
    }

    if (!this._eventsBound) {
      this._manager.events.addUserLoaded((user) => {
        this.setUser(user)
      })
      this._manager.events.addUserUnloaded(() => {
        this.setUser(null)
      })
      this._manager.events.addAccessTokenExpired(() => {
        void this.getAccessToken()
      })
      this._manager.events.addSilentRenewError((error) => {
        console.error('OIDC silent renew failed', error)
      })
      this._eventsBound = true
    }

    return this._manager
  }

  private async tryRefreshUser(manager: UserManager): Promise<OidcUser | null> {
    try {
      const user = await manager.signinSilent()
      this.setUser(user)
      return user
    } catch (error) {
      console.warn('Unable to refresh OIDC session.', error)
      await manager.removeUser()
      this.setUser(null)
      this._client.emit('session:expired')
      return null
    }
  }

  private setUser(user: OidcUser | null): void {
    this._user = user && !user.expired ? user : null
  }

  private isExpiredOrExpiring(user: OidcUser | null): boolean {
    if (!user) return false
    if (user.expired) return true
    return (
      typeof user.expires_in === 'number' &&
      user.expires_in <= EXPIRING_SOON_SECONDS
    )
  }

  private getCurrentPath(): string {
    if (!isBrowser()) return '/'
    return (
      window.location.pathname + window.location.search + window.location.hash
    )
  }

  private getAccountUrl(path: string, returnTo: string): string {
    const url = new URL(this._client.resolveUrl(path))
    const next = new URL(this._client.resolveAppUrl(returnTo), url)
    // Django accepts a path regardless of the host it sees, which a dev proxy
    // to a remote backend relies on.
    url.searchParams.set(
      'next',
      next.origin === url.origin
        ? next.pathname + next.search + next.hash
        : next.toString()
    )
    return url.toString()
  }

  private getCurrentUrl(): string {
    if (!isBrowser()) {
      return this._client.oidc
        ? this._client.resolveAppUrl(this._client.oidc.redirectPath)
        : this._client.resolveAppUrl('/')
    }
    return window.location.href
  }
}
