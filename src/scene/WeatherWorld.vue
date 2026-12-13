<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { Stars } from '@tresjs/cientos'
import { useLoop, useTres, useTresContext } from '@tresjs/core'
import { PerspectiveCamera } from 'three'
import type { SceneView } from '../domain/weather'
import { createSceneContent, type SceneContent } from './sceneContent'
import { isNarrowViewport } from './sceneLook'

const props = defineProps<{ scene: SceneView }>()

const { scene: tresScene } = useTres()
const { camera: cameras } = useTresContext()
const { onBeforeRender, start, stop } = useLoop()

const viewCamera = new PerspectiveCamera(48, 1, 0.1, 200)
viewCamera.name = 'view'
viewCamera.position.set(0, 1.6, 15)
viewCamera.lookAt(0, 5.2, -4)
tresScene.value.add(viewCamera)
cameras.registerCamera(viewCamera, true)

const narrow = ref(isNarrowViewport(window.innerWidth))
let content: SceneContent | null = null

function mountContent(next: SceneContent): void {
  if (content) {
    for (const object of content.objects) {
      tresScene.value.remove(object)
    }

    content.dispose()
  }

  content = next
  for (const object of next.objects) {
    tresScene.value.add(object)
  }

  tresScene.value.fog = next.fog
}

function rebuild(): void {
  mountContent(createSceneContent(props.scene, window.innerWidth))
}

watch(
  () => [
    props.scene.kind,
    props.scene.isDay,
    props.scene.cloudCover,
    props.scene.precipitation,
    props.scene.windSpeed,
    props.scene.reducedMotion,
    narrow.value,
  ],
  rebuild,
  { immediate: true },
)

onBeforeRender(({ delta }) => {
  if (document.hidden) {
    return
  }

  content?.update(delta)
})

function onResize(): void {
  const next = isNarrowViewport(window.innerWidth)
  if (next !== narrow.value) {
    narrow.value = next
  }
}

function syncVisibility(): void {
  if (document.hidden) {
    stop()
    return
  }

  start()
}

onMounted(() => {
  window.addEventListener('resize', onResize)
  document.addEventListener('visibilitychange', syncVisibility)
  syncVisibility()
})

onUnmounted(() => {
  window.removeEventListener('resize', onResize)
  document.removeEventListener('visibilitychange', syncVisibility)

  if (content) {
    for (const object of content.objects) {
      tresScene.value.remove(object)
    }

    content.dispose()
    content = null
  }

  tresScene.value.fog = null
  tresScene.value.remove(viewCamera)
  cameras.deregisterCamera(viewCamera)
})
</script>

<template>
  <Stars v-if="!scene.isDay" :count="1400" :size="0.55" :radius="70" :depth="18" />
</template>
