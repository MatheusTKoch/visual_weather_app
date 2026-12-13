<script setup lang="ts">
import { computed } from 'vue'
import { copy } from '@/domain/copy'
import { formatDecimal } from '@/domain/format'
import { sceneLabel, windCardinal } from '@/domain/weather'
import type { DailyPoint, ScreenStatus, WeatherSnapshot } from '@/domain/weather'

const props = defineProps<{
  status: ScreenStatus
  snapshot: WeatherSnapshot | null
  errorMessage: string | null
}>()

const statusMessage = computed((): string | null => {
  switch (props.status) {
    case 'idle':
      return copy.idle
    case 'loading':
      return copy.loading
    case 'not-found':
      return copy.notFound
    case 'error':
      return props.errorMessage ?? copy.error
    case 'ready':
      return null
  }
})

const details = computed((): WeatherSnapshot | null => {
  if (props.snapshot == null) {
    return null
  }
  if (props.status === 'idle' || props.status === 'not-found') {
    return null
  }
  return props.snapshot
})

const currentDay = computed(() => details.value?.current.time.slice(0, 10) ?? '')

const todayForecast = computed((): DailyPoint | null => {
  const snapshot = details.value
  if (snapshot == null || snapshot.daily.length === 0) {
    return null
  }
  const match = snapshot.daily.find((day) => day.date.slice(0, 10) === currentDay.value)
  return match ?? snapshot.daily[0] ?? null
})

const followingDays = computed((): DailyPoint[] => {
  const snapshot = details.value
  if (snapshot == null) {
    return []
  }
  return snapshot.daily.filter((day) => day.date.slice(0, 10) > currentDay.value)
})

function clock(value: string): string {
  const match = /T(\d{2}:\d{2})/.exec(value)
  return match?.[1] ?? value
}

function formatTemperature(value: number): string {
  return `${formatDecimal(value, 1)} °C`
}

function formatMeasure(value: number, digits = 1): string {
  return formatDecimal(value, digits)
}
</script>

<template>
  <section class="panel">
    <p v-if="statusMessage !== null" class="status">{{ statusMessage }}</p>

    <template v-if="details">
      <header class="now">
        <h2>{{ details.place.name }}</h2>
        <p>{{ sceneLabel(details.current.scene) }}</p>
        <p class="temperature">{{ formatTemperature(details.current.temperature) }}</p>
      </header>

      <dl class="metrics">
        <div>
          <dt>Sensação</dt>
          <dd>{{ formatTemperature(details.current.apparentTemperature) }}</dd>
        </div>
        <div>
          <dt>Umidade</dt>
          <dd>{{ details.current.humidity }}%</dd>
        </div>
        <div>
          <dt>Vento</dt>
          <dd>
            {{ formatMeasure(details.current.windSpeed) }} km/h
            {{ windCardinal(details.current.windDirection) }}
          </dd>
        </div>
        <div>
          <dt>Precipitação</dt>
          <dd>{{ formatMeasure(details.current.precipitation) }} mm</dd>
        </div>
        <template v-if="todayForecast">
          <div>
            <dt>Nascer do sol</dt>
            <dd>{{ clock(todayForecast.sunrise) }}</dd>
          </div>
          <div>
            <dt>Pôr do sol</dt>
            <dd>{{ clock(todayForecast.sunset) }}</dd>
          </div>
        </template>
      </dl>

      <section>
        <h3>Hoje</h3>
        <ul class="hours">
          <li v-for="hour in details.hourly" :key="hour.time">
            <span>{{ clock(hour.time) }}</span>
            <span>{{ formatTemperature(hour.temperature) }}</span>
          </li>
        </ul>
      </section>

      <section v-if="followingDays.length > 0">
        <h3>Próximos dias</h3>
        <ul class="days">
          <li v-for="day in followingDays" :key="day.date">
            <span>{{ day.date }}</span>
            <span>{{ formatTemperature(day.tempMax) }}</span>
            <span>{{ formatTemperature(day.tempMin) }}</span>
            <span>{{ day.precipitationProbability }}%</span>
            <span v-if="day.uvIndex !== null">UV {{ formatMeasure(day.uvIndex, 2) }}</span>
            <span>{{ sceneLabel(day.scene) }}</span>
          </li>
        </ul>
      </section>
    </template>

    <p class="attribution">
      <a :href="copy.attributionUrl">{{ copy.attribution }}</a>
    </p>
  </section>
</template>

<style scoped>
.now {
  display: grid;
  gap: 0.25rem;
}

h2,
h3,
p {
  margin: 0;
}

.temperature {
  font-size: 2.5rem;
  line-height: 1.1;
}

.metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: 0.75rem 1rem;
  margin: 0.25rem 0 0;
}

.metrics div {
  margin: 0;
}

dt {
  font-size: 0.8rem;
  opacity: 0.8;
}

dd {
  margin: 0.15rem 0 0;
}

.hours,
.days {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
}

.hours {
  display: flex;
  gap: 0.75rem;
  overflow-x: auto;
  scroll-snap-type: x proximity;
  scroll-behavior: smooth;
  overscroll-behavior-x: contain;
  padding-bottom: 0.4rem;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.35) transparent;
}

.hours li {
  flex: 0 0 auto;
  scroll-snap-align: start;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  min-width: 3.4rem;
  padding: 0.35rem 0.4rem;
  border-radius: 0.65rem;
  background: rgba(255, 255, 255, 0.08);
  white-space: nowrap;
}

.days li {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
}

.days {
  display: grid;
  gap: 0.45rem;
}

.attribution {
  margin-top: 0.25rem;
  font-size: 0.85rem;
}
</style>
