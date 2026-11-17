// Plotly cannot read CSS variables, so resolve the Vuetify theme role at call time.
export function themeRgba(role: string, alpha = 1): string {
  const channels = getComputedStyle(document.documentElement)
    .getPropertyValue(`--v-theme-${role}`)
    .trim()
  return `rgba(${channels || '0, 0, 0'}, ${alpha})`
}
