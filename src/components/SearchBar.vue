<script setup lang="ts">
import { ref, watch } from 'vue'
import { copy } from '@/domain/copy'

const props = defineProps<{
  busy?: boolean
}>()

const emit = defineEmits<{
  buscar: [query: string]
  localizar: []
}>()

const query = ref('')
const action = ref<'buscar' | 'localizar' | null>(null)

watch(
  () => props.busy,
  (busy) => {
    if (!busy) action.value = null
  },
)

function locked(): boolean {
  return props.busy === true || action.value != null
}

function submitSearch(): void {
  if (locked()) return
  const text = query.value.trim()
  if (text === '') return
  action.value = 'buscar'
  emit('buscar', text)
}

function locate(): void {
  if (locked()) return
  action.value = 'localizar'
  emit('localizar')
}
</script>

<template>
  <form class="panel" :aria-busy="locked()" @submit.prevent="submitSearch">
    <label>
      {{ copy.searchLabel }}
      <input v-model="query" type="text" name="cidade" autocomplete="off" />
    </label>
    <button type="submit" :disabled="locked()">
      {{ action === 'buscar' ? copy.searchBusy : copy.searchButton }}
    </button>
    <button type="button" :disabled="locked()" @click="locate">
      {{ action === 'localizar' ? copy.locateBusy : copy.locateButton }}
    </button>
  </form>
</template>

<style scoped>
form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: flex-end;
}

label {
  display: grid;
  gap: 0.35rem;
  flex: 1 1 14rem;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
</style>
