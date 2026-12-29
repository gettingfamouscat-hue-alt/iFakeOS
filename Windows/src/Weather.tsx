import { useState, useEffect } from 'react'
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSun,
  Moon,
  Snowflake,
  Sun,
  Navigation,
  MapPin,
  Search,
  RefreshCw,
} from 'lucide-react'
import { useSaved } from './common'
export type City = { name: string; lat: number; lon: number }
type Forecast = {
  current: {
    temperature_2m: number
    weather_code: number
    is_day: number
    wind_speed_10m: number
    relative_humidity_2m: number
  }
  daily: {
    time: string[]
    temperature_2m_max: number[]
    temperature_2m_min: number[]
    weather_code: number[]
  }
  location: string
  when: number
}
function describe(code: number, day: boolean) {
  if (code === 0) return { symbol: day ? Sun : Moon, text: day ? 'Sunny' : 'Clear' }
  if (code <= 2)
    return { symbol: day ? CloudSun : CloudMoon, text: code === 1 ? 'Mostly Clear' : 'Partly Cloudy' }
  if (code === 3) return { symbol: Cloud, text: 'Cloudy' }
  if (code <= 48) return { symbol: CloudFog, text: 'Foggy' }
  if (code <= 57) return { symbol: CloudDrizzle, text: 'Drizzle' }
  if (code >= 95) return { symbol: CloudLightning, text: 'Thunderstorms' }
  if ((code >= 71 && code <= 77) || code >= 85) return { symbol: Snowflake, text: 'Snow' }
  return { symbol: CloudRain, text: 'Rain' }
}
export function useWeather(online: boolean) {
  const [city, select] = useSaved<City>('city', { name: 'Cupertino', lat: 37.32, lon: -122.03 })
  const [forecast, set] = useSaved<Forecast | null>('forecast', null)
  const [fahrenheit, change] = useSaved('fahrenheit', true)
  const [status, report] = useState('')
  const [refresh, tick] = useState(0)
  const key = city.lat + ',' + city.lon
  useEffect(() => {
    let stale = false
    if (!online) {
      report('Offline')
      return
    }
    const fetchWeather = async () => {
      report('Updating…')
      try {
        const result = await window.device.data('weather', city)
        if (!stale && result.current && result.daily) {
          set({ ...result, location: key, when: Date.now() })
          report('')
        }
      } catch {
        if (!stale) report('Weather unavailable')
      }
    }
    void fetchWeather()
    const timer = setInterval(fetchWeather, 900000)
    return () => {
      stale = true
      clearInterval(timer)
    }
  }, [online, key, refresh])
  const f = forecast?.location === key ? forecast : null
  const temp = (n?: number) => (n == null ? '–' : Math.round(fahrenheit ? (n * 9) / 5 + 32 : n) + '°')
  const day = f ? !!f.current.is_day : true
  const { text, symbol } = describe(f?.current.weather_code ?? 2, day)
  return {
    city,
    select,
    f,
    day,
    temp,
    change,
    fahrenheit,
    status,
    symbol,
    text,
    refresh: () => tick((x) => x + 1),
  }
}
export type WeatherData = ReturnType<typeof useWeather>
export function WeatherWidget({ weather: w }: { weather: WeatherData }) {
  const Symbol = w.symbol
  return (
    <div className={'widget weatherWidget ' + (w.day ? '' : 'night')}>
      <div>
        <span>{w.city.name}</span>
        <Navigation size={12} fill="white" />
      </div>
      <strong>{w.temp(w.f?.current.temperature_2m)}</strong>
      <Symbol
        size={24}
        strokeWidth={2.25}
        color={Symbol === Sun ? '#ffda41' : 'white'}
        fill={Symbol === Sun ? '#ffda41' : '#ffffffcd'}
      />
      <p>{w.f ? w.text : w.status}</p>
      {w.f && (
        <p>
          H:{w.temp(w.f.daily.temperature_2m_max[0])} L:{w.temp(w.f.daily.temperature_2m_min[0])}
        </p>
      )}
    </div>
  )
}
export function Month({ now }: { now: Date }) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getDay()
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  return (
    <div className="widget month">
      <span>{now.toLocaleDateString('en-US', { month: 'long' }).toUpperCase()}</span>
      <div className={days + start > 35 ? 'six' : ''}>
        {'SMTWTFS'.split('').map((v, i) => (
          <b key={i}>{v}</b>
        ))}
        {Array.from({ length: days + start }, (_, i) => (
          <span key={i} className={i + 1 - start === now.getDate() ? 'today' : ''}>
            {i >= start ? i + 1 - start : ''}
          </span>
        ))}
      </div>
    </div>
  )
}
export function WeatherApp({ weather: w }: { weather: WeatherData }) {
  const [q, search] = useState('')
  const [result, set] = useState<any[]>([])
  const [msg, report] = useState('')
  const f = w.f
  return (
    <div className={'screen scroll weatherApp ' + (w.day ? '' : 'night')}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!q) return
          report('Searching…')
          set([])
          try {
            const r = await window.device.data('city', q)
            set(r.results || [])
            report(r.results?.length ? '' : 'No cities found')
          } catch {
            report('Search unavailable')
          }
        }}
      >
        <Search size={18} />
        <input
          placeholder="Search for a city"
          value={q}
          onChange={(e) => {
            search(e.target.value)
            if (!e.target.value) {
              set([])
              report('')
            }
          }}
        />
        <button aria-label="Search">Go</button>
      </form>
      {msg && <p>{msg}</p>}
      {!!result.length && (
        <div className="cityResults">
          {result.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                w.select({ name: c.name, lat: c.latitude, lon: c.longitude })
                search('')
                set([])
              }}
            >
              <MapPin size={15} /> {c.name}, {c.admin1 || c.country}
            </button>
          ))}
        </div>
      )}
      <h2>{w.city.name}</h2>
      <strong>{w.temp(f?.current.temperature_2m)}</strong>
      <p>{f ? w.text : w.status}</p>
      {f && (
        <>
          <p>
            H:{w.temp(f.daily.temperature_2m_max[0])} L:{w.temp(f.daily.temperature_2m_min[0])}
          </p>
          <section>
            <small>7-DAY FORECAST</small>
            {f.daily.time.map((time, i) => {
              const Symbol = describe(f.daily.weather_code[i], true).symbol
              return (
                <div key={time}>
                  <b>
                    {i
                      ? new Date(time + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' })
                      : 'Today'}
                  </b>
                  <Symbol size={21} />
                  <span>{w.temp(f.daily.temperature_2m_min[i])}</span>
                  <i />
                  <b>{w.temp(f.daily.temperature_2m_max[i])}</b>
                </div>
              )
            })}
          </section>
          <p style={{ fontSize: 14 }}>
            Humidity {f.current.relative_humidity_2m}% · Wind {f.current.wind_speed_10m} km/h
          </p>
          <small>{w.status || 'Updated ' + new Date(f.when).toLocaleTimeString()}</small>
        </>
      )}
      <footer>
        <button onClick={() => w.change(!w.fahrenheit)}>°{w.fahrenheit ? 'F' : 'C'}</button>
        <small>Weather by Open-Meteo</small>
        <button aria-label="Refresh" onClick={w.refresh}>
          <RefreshCw size={19} />
        </button>
      </footer>
    </div>
  )
}
