<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SearchBar from '@/components/SearchBar.vue'
import WeatherCard from '@/components/WeatherCard.vue'
import { parseSceneOverride } from '@/domain/weather'
import WeatherCanvas from '@/scene/WeatherCanvas.vue'
import { fetchWeather, fetchWeatherByCoords, searchPlaces } from '@/services/openMeteo'
import {
  cidadeFromParam,
  createWeatherScreen,
  firstQueryValue,
  forceFallbackFromQuery,
  resolveScene,
  resultLocation,
  subscribeReducedMotion,
} from '@/views/weatherScreen'

const route = useRoute()
const router = useRouter()

const screen = createWeatherScreen({
  searchPlaces: (name) => searchPlaces(name),
  fetchWeather: (place) => fetchWeather(place),
  fetchWeatherByCoords: (latitude, longitude, label) =>
    fetchWeatherByCoords(latitude, longitude, label),
})

const reducedMotion = ref(false)
const stopReducedMotion = subscribeReducedMotion((matches) => {
  reducedMotion.value = matches
})
onUnmounted(stopReducedMotion)

const sceneOverride = computed(() => parseSceneOverride(firstQueryValue(route.query.cena)))

const scene = computed(() =>
  resolveScene({
    override: sceneOverride.value,
    snapshot: screen.snapshot,
    reducedMotion: reducedMotion.value,
  }),
)

const forceFallback = computed(() => forceFallbackFromQuery(firstQueryValue(route.query.webgl)))

function onBuscar(cidade: string): void {
  const location = resultLocation(cidade)
  if (location == null) return
  void router.push(location)
}

function onLocalizar(): void {
  if (sceneOverride.value != null) return
  void screen.locate()
}

watch(
  () => `${cidadeFromParam(route.params.cidade)}\n${firstQueryValue(route.query.cena) ?? ''}`,
  () => {
    void screen.applyRoute({
      cidade: cidadeFromParam(route.params.cidade),
      cena: firstQueryValue(route.query.cena),
    })
  },
  { immediate: true },
)
</script>

<template>
  <main class="stage">
    <WeatherCanvas :scene="scene" :force-fallback="forceFallback" />
    <div class="overlay">
      <SearchBar @buscar="onBuscar" @localizar="onLocalizar" />
      <WeatherCard
        :status="screen.status"
        :snapshot="screen.snapshot"
        :error-message="screen.errorMessage"
      />
    </div>
  </main>
</template>

<style scoped>
.stage {
  position: relative;
  min-height: 100vh;
  background: transparent;
}

.overlay {
  position: relative;
  z-index: 1;
  background: transparent;
  pointer-events: none;
}

.overlay :deep(.panel) {
  pointer-events: auto;
}
</style>
