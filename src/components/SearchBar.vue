<script setup lang="ts">
import { ref } from 'vue'
import { copy } from '@/domain/copy'

const emit = defineEmits<{
  buscar: [query: string]
  localizar: []
}>()

const query = ref('')

function submitSearch(): void {
  const text = query.value.trim()
  if (text === '') {
    return
  }
  emit('buscar', text)
}
</script>

<template>
  <form class="panel" @submit.prevent="submitSearch">
    <label>
      {{ copy.searchLabel }}
      <input v-model="query" type="text" name="cidade" autocomplete="off" />
    </label>
    <button type="submit">{{ copy.searchButton }}</button>
    <button type="button" @click="emit('localizar')">{{ copy.locateButton }}</button>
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
</style>
