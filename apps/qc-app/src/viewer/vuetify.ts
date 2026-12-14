import 'vuetify/styles'
import { createVuetify, type ThemeDefinition } from 'vuetify'
import { VBtn } from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { md3 } from 'vuetify/blueprints'
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'

const hydroshare: ThemeDefinition = {
  dark: false,
  colors: {
    primary: '#428BD2',
    secondary: '#4BB5C1',
    background: '#FFFFFF',
    surface: '#FFFFFF',
    'on-surface': '#333333',
    'on-background': '#333333',
    default: '#757575',
    error: '#D9534F',
    info: '#5BC0DE',
    success: '#5CB85C',
    warning: '#F0AD4E',
    navbar: '#272e3d',
  },
}

const field = { density: 'compact', variant: 'outlined', hideDetails: 'auto' }

/** Vuetify configured to match the HydroShare landing page. */
export default createVuetify({
  blueprint: md3,
  directives,
  aliases: { VBtnPrimary: VBtn, VBtnSecondary: VBtn, VBtnCancel: VBtn, VBtnDelete: VBtn, VBtnAdd: VBtn },
  defaults: {
    global: { rounded: 'sm' },
    VIcon: { size: 'small' },
    VBtn: { density: 'comfortable', rounded: 'sm', class: 'text-none' },
    VBtnPrimary: { color: 'primary', variant: 'flat', rounded: 'sm' },
    VBtnCancel: { color: 'grey', variant: 'text' },
    VTextField: field,
    VAutocomplete: field,
    VSelect: field,
    VCombobox: field,
    VTextarea: field,
    VCheckbox: { density: 'compact', hideDetails: true },
    VTable: { density: 'compact' },
    VTooltip: { location: 'top' },
  },
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  theme: { defaultTheme: 'hydroshare', themes: { hydroshare } },
})
