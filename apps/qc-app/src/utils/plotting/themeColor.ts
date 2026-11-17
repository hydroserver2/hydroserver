import vuetify from '@hydroserver/design-system/vue/vuetify'

// Plotly cannot read CSS variables, so resolve the role from the shared theme.
export function themeHex(role: string): string {
  const color = vuetify.theme.current.value.colors[role]
  if (typeof color !== 'string') {
    throw new Error(`Unknown theme color role: ${role}`)
  }
  return color
}

export function themeRgba(role: string, alpha = 1): string {
  const hex = themeHex(role).replace('#', '')
  const full =
    hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
  const own = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1
  return `rgba(${r}, ${g}, ${b}, ${+(own * alpha).toFixed(3)})`
}
