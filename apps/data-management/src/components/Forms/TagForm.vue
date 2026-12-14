<template>
  <v-form
    class="tag-form"
    validate-on="submit"
    :disabled="saving"
    @submit.prevent="submit"
  >
    <div class="tag-form__fields">
      <v-combobox
        v-model="key"
        label="Key"
        class="required-label"
        :items="suggestedKeys"
        :rules="keyRules"
        :autofocus="!originalKey || tagOwner === 'site'"
        density="comfortable"
        hide-details="auto"
      />
      <v-combobox
        v-model="value"
        label="Value"
        class="required-label"
        :items="suggestedValues"
        :rules="valueRules"
        :autofocus="!!originalKey && tagOwner === 'datastream'"
        density="comfortable"
        hide-details="auto"
      />
    </div>
    <div class="tag-form__actions">
      <v-btn-cancel :disabled="saving" @click="emit('cancel')">
        Cancel
      </v-btn-cancel>
      <v-btn-dialog-action type="submit" :loading="saving">
        {{ submitLabel ?? 'Save tag' }}
      </v-btn-dialog-action>
    </div>
  </v-form>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Tags } from '@hydroserver/client'
import type { SubmitEventPromise } from 'vuetify'

const props = defineProps<{
  originalKey?: string
  originalValue?: string
  tags?: Tags | null
  tagOwner: 'site' | 'datastream'
  suggestions: Record<string, string[]>
  saving: boolean
  submitLabel?: string
}>()
const emit = defineEmits<{ cancel: []; save: [key: string, value: string] }>()

const key = ref<string | null>(props.originalKey ?? '')
const value = ref<string | null>(props.originalValue ?? '')
const collator = new Intl.Collator(undefined, {
  sensitivity: 'base',
  numeric: true,
})
const suggestedKeys = computed(() =>
  Object.keys(props.suggestions).sort(collator.compare)
)
const suggestedValues = computed(() => {
  const tagKey = tagKeyFor(key.value)
  const values = Object.hasOwn(props.suggestions, tagKey)
    ? props.suggestions[tagKey]
    : []
  return [...values].sort(collator.compare)
})

const keyRules = [
  (input: string | null) => !!input?.trim() || 'Enter a key.',
  (input: string | null) => {
    const tagKey = tagKeyFor(input)
    return (
      tagKey === props.originalKey ||
      !Object.hasOwn(props.tags ?? {}, tagKey) ||
      `This ${props.tagOwner} already has that key.`
    )
  },
]
const valueRules = [
  (input: string | null) => !!input?.trim() || 'Enter a value.',
]

function tagKeyFor(input: string | null) {
  return input === props.originalKey ? input : (input?.trim() ?? '')
}

async function submit(event: SubmitEventPromise) {
  if (props.saving) return
  const { valid } = await event
  if (valid) emit('save', tagKeyFor(key.value), value.value!.trim())
}
</script>

<style scoped>
.tag-form {
  padding: var(--hs-space-16) var(--hs-space-12) var(--hs-space-12);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-md);
}

.tag-form__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: var(--hs-space-12);
}

.tag-form__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--hs-space-8);
  margin-top: var(--hs-space-12);
}
</style>
