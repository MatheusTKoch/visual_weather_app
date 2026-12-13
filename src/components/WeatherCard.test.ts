import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { copy } from '@/domain/copy'
import type { WeatherSnapshot } from '@/domain/weather'
import WeatherCard from './WeatherCard.vue'

function portoAlegre(): WeatherSnapshot {
  return {
    place: {
      name: 'Porto Alegre',
      country: 'Brasil',
      admin1: 'Rio Grande do Sul',
      latitude: -30.03,
      longitude: -51.23,
      timezone: 'America/Sao_Paulo',
    },
    current: {
      time: '2026-12-13T15:00',
      temperature: 21.2,
      apparentTemperature: 20.6,
      humidity: 72,
      precipitation: 0.2,
      weatherCode: 2,
      cloudCover: 40,
      windSpeed: 14,
      windDirection: 90,
      isDay: true,
      scene: 'partly-cloudy',
    },
    hourly: [
      {
        time: '2026-12-13T15:00',
        temperature: 21.2,
        precipitationProbability: 10,
        weatherCode: 2,
        scene: 'partly-cloudy',
      },
      {
        time: '2026-12-13T16:00',
        temperature: 20.4,
        precipitationProbability: 20,
        weatherCode: 3,
        scene: 'cloudy',
      },
    ],
    daily: [
      {
        date: '2026-12-13',
        tempMax: 27.4,
        tempMin: 18.1,
        precipitationProbability: 30,
        weatherCode: 2,
        scene: 'partly-cloudy',
        sunrise: '2026-12-13T05:18',
        sunset: '2026-12-13T19:32',
        uvIndex: 8,
      },
      {
        date: '2026-12-14',
        tempMax: 24.0,
        tempMin: 17.5,
        precipitationProbability: 60,
        weatherCode: 61,
        scene: 'rain',
        sunrise: '2026-12-14T05:19',
        sunset: '2026-12-14T19:33',
        uvIndex: null,
      },
    ],
    fetchedAt: '2026-12-13T18:00:00.000Z',
  }
}

describe('WeatherCard', () => {
  it('no estado idle mostra a frase de espera e a atribuição', () => {
    const wrapper = mount(WeatherCard, {
      props: { status: 'idle', snapshot: null, errorMessage: null },
    })

    expect(wrapper.text()).toContain(copy.idle)
    expect(wrapper.text()).toContain(copy.attribution)
    expect(wrapper.get('a').attributes('href')).toBe(copy.attributionUrl)
  })

  it('no estado ready mostra a temperatura com um decimal', () => {
    const wrapper = mount(WeatherCard, {
      props: { status: 'ready', snapshot: portoAlegre(), errorMessage: null },
    })

    expect(wrapper.text()).toContain('21.2')
    expect(wrapper.text()).toContain('Porto Alegre')
  })

  it('no estado not-found mostra a frase de cidade não encontrada', () => {
    const wrapper = mount(WeatherCard, {
      props: { status: 'not-found', snapshot: null, errorMessage: null },
    })

    expect(wrapper.text()).toContain(copy.notFound)
  })
})
