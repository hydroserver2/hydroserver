export type HsNavRailItem = {
  id: string
  label: string
  icon: string
  badge?: number
  disabled?: boolean
  tooltip?: string
  activeColor?: string
  activeBackground?: string
}

export type HsQueryQualifier = {
  key: string
  label: string
  values: readonly string[]
}

export type HsTableFilterOption = {
  value: string
  label: string
  subtitle?: string
  icon?: string
  color?: string
}
