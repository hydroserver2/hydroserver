import 'vuetify/styles'

import { createVuetify, type ThemeDefinition } from 'vuetify'
import { VBtn } from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { md3 } from 'vuetify/blueprints'
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'
import { vuetifyColors } from '@hydroserver/design-system/vue/vuetify-colors'

// colors.css (imported in main.ts) is the canonical palette; vuetifyColors is
// generated from it so Vuetify gets the same concrete values.
const theme: ThemeDefinition = {
  dark: false,
  colors: vuetifyColors,
}

const textFieldAttrs = {
  variant: 'outlined',
}

const btnAttrs = {
  color: 'primary',
  style: 'text-transform: none;', // Remove uppercase text
  rounded: 'lg',
}

const menuDefaults = {
  menuProps: { maxHeight: 320 },
  virtualScroll: false,
  // Disable browser/Google autofill suggestions, which overlay the dropdown
  // options and make them hard to read (see issue #420).
  autocomplete: 'off',
}

export default createVuetify({
  blueprint: md3,
  directives,
  aliases: {
    VBtnPrimary: VBtn,
    VBtnDialogAction: VBtn,
    VBtnCancel: VBtn,
    VBtnDestructive: VBtn,
    VBtnIcon: VBtn,
    VBtnPageAction: VBtn,
  },
  defaults: {
    global: {
      density: 'compact',
    },
    // qc-app's tables and plot chrome are icon-dense; keep the smaller icon
    // size the rest of the app was already built around instead of md3's
    // default (28px), which crowds the compact rows.
    VIcon: { size: 'small' },
    VToolbar: { density: 'default' },
    VDataTable: { density: 'default' },
    VTextField: textFieldAttrs,
    VAutocomplete: { ...textFieldAttrs, ...menuDefaults },
    VSelect: menuDefaults,
    VCombobox: {
      variant: 'outlined',
      ...menuDefaults,
    },
    VVirtualScroll: {
      itemHeight: 64,
      bench: 12,
      height: 320,
    },
    VTextarea: textFieldAttrs,
    VCheckbox: textFieldAttrs,
    VBtn: btnAttrs,
    VBtnPrimary: btnAttrs,
    VBtnDialogAction: {
      ...btnAttrs,
      color: 'primary',
      rounded: 'lg',
    },
    VBtnDestructive: {
      ...btnAttrs,
      color: 'delete',
    },
    VBtnCancel: {
      ...btnAttrs,
      color: 'grey',
      variant: 'text',
    },
    VBtnIcon: {
      ...btnAttrs,
      color: 'grey',
      rounded: 'sm',
      variant: 'text',
    },
    VBtnPageAction: {
      ...btnAttrs,
      color: 'secondary',
      rounded: 'sm',
      variant: 'flat',
    },
  },
  theme: {
    defaultTheme: 'theme',
    themes: {
      theme,
    },
    variations: {
      colors: ['primary', 'secondary', 'surface'],
      lighten: 6,
      darken: 6,
    },
  },
  icons: {
    defaultSet: 'mdi',
    aliases,
    sets: { mdi },
  },
})
