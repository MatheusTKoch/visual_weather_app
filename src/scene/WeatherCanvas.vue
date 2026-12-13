<script setup lang="ts">
import { computed } from 'vue'
import { TresCanvas } from '@tresjs/core'
import type { SceneView } from '../domain/weather'
import { skyHorizon } from './sceneLook'
import { hasWebGL } from './webgl'
import WeatherWorld from './WeatherWorld.vue'

const props = defineProps<{
  scene: SceneView
  forceFallback?: boolean
}>()

const webgl = hasWebGL()
const showCanvas = computed(() => webgl && props.forceFallback !== true)
const clearColor = computed(() => skyHorizon(props.scene.kind, props.scene.isDay))
const dpr: [number, number] = [1, 2]
</script>

<template>
  <div
    class="weather-canvas"
    :data-scene="scene.kind"
    :data-day="scene.isDay ? 'day' : 'night'"
  >
    <TresCanvas
      v-if="showCanvas"
      :clear-color="clearColor"
      :dpr="dpr"
      :style="{ pointerEvents: 'none' }"
    >
      <WeatherWorld :scene="scene" />
    </TresCanvas>
    <div v-else data-fallback class="weather-fallback" />
  </div>
</template>

<style>
.weather-canvas {
  position: fixed;
  z-index: 0;
  inset: 0;
  width: 100%;
  height: 100%;
  height: 100dvh;
  overflow: hidden;
  pointer-events: none;
}

.weather-canvas canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.weather-canvas [data-fallback] {
  position: absolute;
  inset: 0;
}

.weather-canvas[data-scene='clear'] [data-fallback] {
  background: linear-gradient(180deg, #5eaff0 0%, #d7f3ff 100%);
}

.weather-canvas[data-scene='partly-cloudy'] [data-fallback] {
  background: linear-gradient(180deg, #8eafd0 0%, #e7eef5 100%);
}

.weather-canvas[data-scene='cloudy'] [data-fallback] {
  background: linear-gradient(180deg, #8d99a8 0%, #d5dbe3 100%);
}

.weather-canvas[data-scene='fog'] [data-fallback] {
  background: linear-gradient(180deg, #b7c0c8 0%, #e4e9ed 100%);
}

.weather-canvas[data-scene='drizzle'] [data-fallback] {
  background: linear-gradient(180deg, #6f8ba0 0%, #c5d0d8 100%);
}

.weather-canvas[data-scene='rain'] [data-fallback] {
  background: linear-gradient(180deg, #4d6478 0%, #9aabba 100%);
}

.weather-canvas[data-scene='snow'] [data-fallback] {
  background: linear-gradient(180deg, #c5d7e6 0%, #f4f7fb 100%);
}

.weather-canvas[data-scene='storm'] [data-fallback] {
  background: linear-gradient(180deg, #2c3544 0%, #1c2430 100%);
}

.weather-canvas[data-day='night'][data-scene='clear'] [data-fallback] {
  background: linear-gradient(180deg, #070b18 0%, #1a2744 100%);
}

.weather-canvas[data-day='night'][data-scene='partly-cloudy'] [data-fallback] {
  background: linear-gradient(180deg, #101628 0%, #2a3348 100%);
}

.weather-canvas[data-day='night'][data-scene='cloudy'] [data-fallback] {
  background: linear-gradient(180deg, #151922 0%, #323846 100%);
}

.weather-canvas[data-day='night'][data-scene='fog'] [data-fallback] {
  background: linear-gradient(180deg, #242a32 0%, #4a525c 100%);
}

.weather-canvas[data-day='night'][data-scene='drizzle'] [data-fallback] {
  background: linear-gradient(180deg, #121820 0%, #2c3a4a 100%);
}

.weather-canvas[data-day='night'][data-scene='rain'] [data-fallback] {
  background: linear-gradient(180deg, #0e141c 0%, #243040 100%);
}

.weather-canvas[data-day='night'][data-scene='snow'] [data-fallback] {
  background: linear-gradient(180deg, #161e2c 0%, #3d4a5c 100%);
}

.weather-canvas[data-day='night'][data-scene='storm'] [data-fallback] {
  background: linear-gradient(180deg, #0c1018 0%, #1a2030 100%);
}
</style>
