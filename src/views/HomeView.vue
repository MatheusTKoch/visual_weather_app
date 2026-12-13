<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SearchBar from '@/components/SearchBar.vue'
import WeatherCard from '@/components/WeatherCard.vue'
import { copy } from '@/domain/copy'
import { parseSceneOverride } from '@/domain/weather'
import WeatherCanvas from '@/scene/WeatherCanvas.vue'
import { fetchWeather, fetchWeatherByCoords, searchPlaces } from '@/services/openMeteo'
import {
  cidadeFromParam,
  createWeatherScreen,
  firstQueryValue,
  forceFallbackFromQuery,
  locateLocation,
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
const logoSrc = `${import.meta.env.BASE_URL}icon.png`

function onBuscar(cidade: string): void {
  const location = resultLocation(cidade)
  if (location == null) return
  const sameCity =
    route.name === 'Resultado' &&
    cidadeFromParam(route.params.cidade) === cidade.trim() &&
    sceneOverride.value == null &&
    firstQueryValue(route.query.geo) == null
  if (sameCity) {
    void screen.loadCity(cidade)
    return
  }
  void router.push(location)
}

function onLocalizar(): void {
  const alreadyHere =
    route.name === 'Home' &&
    firstQueryValue(route.query.geo) === '1' &&
    sceneOverride.value == null
  if (alreadyHere) {
    void screen.locate()
    return
  }
  void router.push(locateLocation())
}

function onHome(): void {
  screen.reset()
  const atHome =
    route.name === 'Home' &&
    cidadeFromParam(route.params.cidade) === '' &&
    firstQueryValue(route.query.cena) == null &&
    firstQueryValue(route.query.geo) == null &&
    firstQueryValue(route.query.webgl) == null
  if (atHome) return
  void router.push({ name: 'Home' })
}

watch(
  () =>
    [
      cidadeFromParam(route.params.cidade),
      firstQueryValue(route.query.cena) ?? '',
      firstQueryValue(route.query.geo) ?? '',
    ].join('\n'),
  () => {
    void screen.applyRoute({
      cidade: cidadeFromParam(route.params.cidade),
      cena: firstQueryValue(route.query.cena),
      geo: firstQueryValue(route.query.geo),
    })
  },
  { immediate: true },
)
</script>

<template>
  <main class="stage">
    <WeatherCanvas :scene="scene" :force-fallback="forceFallback" />
    <div class="overlay">
      <header class="masthead">
        <button type="button" :aria-label="copy.homeLabel" @click="onHome">
          <img :src="logoSrc" alt="" width="28" height="28" />
          <span>{{ copy.appName }}</span>
        </button>
      </header>
      <SearchBar :busy="screen.status === 'loading'" @buscar="onBuscar" @localizar="onLocalizar" />
      <WeatherCard
        :status="screen.status"
        :snapshot="screen.snapshot"
        :error-message="screen.errorMessage"
      />
      <footer class="site-footer">
        <a :href="copy.githubUrl">{{ copy.github }}</a>
        <span>{{ copy.developedBy }}</span>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.stage {
  position: relative;
  display: flow-root;
  min-height: 100vh;
  min-height: 100dvh;
  background: transparent;
}

.overlay {
  position: relative;
  z-index: 1;
  background: transparent;
  pointer-events: none;
}

.overlay :deep(.panel),
.masthead,
.site-footer {
  pointer-events: auto;
}

.masthead {
  display: flex;
  margin: 1rem 1rem 0;
}

.masthead button {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.3rem 0.85rem 0.3rem 0.35rem;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  background: rgba(16, 24, 40, 0.55);
  color: inherit;
  font: inherit;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
}

.masthead img {
  display: block;
  border-radius: 50%;
  background: #05070c;
}

.site-footer {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.85rem;
  margin: 0.25rem 1rem 1.25rem;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  background: rgba(16, 24, 40, 0.45);
  font-size: 0.8rem;
  color: rgba(244, 247, 251, 0.92);
}

.site-footer a {
  color: #d7ebff;
}
</style>
