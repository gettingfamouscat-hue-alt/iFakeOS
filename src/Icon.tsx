import { memo, useId } from 'react'
import type { ReactNode } from 'react'

type IconProps = { id: string; size?: number; date?: Date }

// The tangents extend past the corners to make a continuous curve at any size.
const squircle =
  'M30 0 H70 C80.4 0 84 .9 88.3 3.1 A20.1 20.1 0 0 1 96.9 11.7 C99.1 16 100 19.6 100 30 V70 C100 80.4 99.1 84 96.9 88.3 A20.1 20.1 0 0 1 88.3 96.9 C84 99.1 80.4 100 70 100 H30 C19.6 100 16 99.1 11.7 96.9 A20.1 20.1 0 0 1 3.1 88.3 C.9 84 0 80.4 0 70 V30 C0 19.6 .9 16 3.1 11.7 A20.1 20.1 0 0 1 11.7 3.1 C16 .9 19.6 0 30 0Z'
const rotate = (angle: number) => `rotate(${angle} 50 50)`
const petals = [
  ['#ff9b1a', '#ffd53c'],
  ['#ffdc0b', '#ffe253'],
  ['#b7d931', '#d4df31'],
  ['#51bc83', '#26b79b'],
  ['#4ea9e1', '#388eda'],
  ['#9081bd', '#9775ba'],
  ['#d474aa', '#ef659c'],
  ['#ff5156', '#ff7744'],
]
const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']

function gearTeeth(count: number, base: number, length: number, width: number) {
  // One path keeps the tiny teeth lightweight when many Settings icons are on screen.
  const point = (r: number, angle: number) =>
    [(50 + Math.sin(angle) * r).toFixed(2), (50 - Math.cos(angle) * r).toFixed(2)].join(' ')
  return Array.from({ length: count }, (_, i) => {
    const step = (2 * Math.PI) / count,
      a = i * step,
      d = (step * width) / 2
    return `M${point(base, a - d)}L${point(base + length, a - 0.69 * d)}L${point(base + length, a + 0.69 * d)}L${point(base, a + d)}Z`
  }).join('')
}
const rim = gearTeeth(54, 38.6, -5.1, 0.62)
const wheel = gearTeeth(48, 26.5, 4.3, 0.69)
const compassTicks = [0, 1].map((n) =>
  Array.from({ length: 40 }, (_, i) => {
    const a = ((2 * i + n) * Math.PI) / 40
    return `M${(50 + 39.7 * Math.sin(a)).toFixed(2)} ${(50 - 39.7 * Math.cos(a)).toFixed(2)}l${(-(n ? 3.5 : 7) * Math.sin(a)).toFixed(2)} ${((n ? 3.5 : 7) * Math.cos(a)).toFixed(2)}`
  }).join(''),
)

export const Icon = memo(
  function Icon({ id, size = 60, date = new Date() }: IconProps) {
    const key = useId()
    const fill = (name: string) => `url(#${key}${name})`
    const gradient = (name: string, colors: string[], x2 = 0, y2 = 1) => (
      <linearGradient id={key + name} key={name} x1={0} y1={0} x2={x2} y2={y2}>
        {colors.map((color, i) => (
          <stop key={i} offset={i / (colors.length - 1)} stopColor={color} />
        ))}
      </linearGradient>
    )
    const bg = (...colors: string[]) =>
      colors.length === 1 ? (
        <rect width="100" height="100" fill={colors[0]} />
      ) : (
        <>
          {gradient('base', colors)}
          <rect width="100" height="100" fill={fill('base')} />
        </>
      )
    const artwork = (): ReactNode => {
      switch (id) {
        case 'tips':
          return (
            <>
              {bg('#ffd938', '#ffac00')}
              <g stroke="white" strokeWidth="4.4" strokeLinecap="round" fill="none">
                <path d="M40 64 C39 54 29 52 29 39 A21 21 0 0 1 71 39 C71 52 61 54 60 64 Z" />
                <path d="M41 72H59 M44 80H56 M50 63V47 M43 40L50 47 57 40" />
              </g>
            </>
          )
        case 'sileo':
          return (
            <>
              {bg('#34dfcd', '#05a4ac')}
              <path
                fill="white"
                fillRule="evenodd"
                d="M44.1 16.1Q50 12.7 55.9 16.1L78 28.9Q84 32.3 84 39V61Q84 67.5 78.2 70.9L56 83.9Q50 87.4 44 83.9L21.8 70.9Q16 67.5 16 61V39Q16 32.3 22 28.9ZM23.2 52Q23.2 49.1 25.8 50.6L33 54.9Q35.7 56.4 35.7 59.3V67Q35.7 70 33.1 68.5L25.8 64.2Q23.2 62.8 23.2 59.9ZM53.6 62.6Q53.6 61.5 54.7 60.8L65.7 54.2Q66.7 53.6 66.7 54.9V57.5Q66.7 58.7 65.7 59.3L54.6 66Q53.6 66.7 53.6 65.4ZM53.6 72.4Q53.6 71.3 54.7 70.6L75.9 58.1Q76.9 57.5 76.9 58.7V61.6Q76.9 62.7 75.9 63.3L54.6 75.9Q53.6 76.6 53.6 75.4Z"
              />
            </>
          )
        case 'zebra':
          return (
            <>
              {bg('#fff')}
              <path
                fill="#e2e9ed"
                d="M22 66Q20 72 26 76Q33 80 38 73Q42 67 46 67Q55 66 55 58Q61 66 61 77.5H76.5V31Q64 23 49 25.6L45 22Q44 21 45 27L41 27.9L37.6 23Q36 22 38.6 29Q36 31 33 39Z"
              />
              <g fill="#292f33">
                <path d="M22 66L25 59Q29 66 33 66.5L42 68Q38 70 37.2 73Q32 80.6 25 75.4Q20 71.8 22 66M26.3 56.8L27.8 53.4C37 52.8 42 55 46 66.4L44 67Q39 55.6 26.3 56.8M29 50.6L30.6 46.9Q44 46 49.3 65.3L46.9 66Q42 49.8 29 50.6M32 43.5L33.8 40Q37 43 39.1 44Q42 46.8 38.4 46Q35 44 32 43.5M36 36.6Q37 28 44 27.8Q47 41 44 41L41 33Q39 35 41 39Q43 44 40 43ZM49 41Q51 40 52.6 46Q54 50 53 53Q52 55 54.8 62.9L52 65Q48 58 50 51Q51 47 49 43Z" />
                <circle cx="44.9" cy="45.9" r="2" />
                <path d="M48.6 25.7Q62 22.7 76.5 31V42.2C70 46 73 64 60.6 70L59.6 66C68 59 65 48 72.4 37.8L68.7 34.8C62 41 68 54 58.9 63L56.8 57.6C62.5 48 59.6 43.5 64.1 32.4L59.5 31C56.8 37.5 58.8 43.2 54.4 50L54 39L55.6 30.6L52 30Z" />
                <path d="M61 73Q70 70 76.5 59V69Q71 74 61.3 77Z" />
              </g>
              <path fill="#64747d" d="M46 26Q50 28 50.5 33Q47 34 46 26" />
              <ellipse cx="25.1" cy="68.3" rx="1.8" ry="2.5" fill="#657883" />
            </>
          )
        case 'cert':
          return (
            <>
              {gradient('back', ['#2e1d8c', '#7550ff', '#a84bff', '#f5a9ff'], 0.75, 1)}
              {gradient('paper', ['#fff', '#dcf7ff', '#d6c2ff', '#ffc8fd', '#95faff'], 1, 0.6)}
              <rect width="100" height="100" fill={fill('back')} />
              <g transform="rotate(-10 50 50)">
                <rect x="20" y="20" width="60" height="65" rx="10" fill="#391797" opacity=".26" />
                <rect x="20" y="16" width="60" height="65" rx="10" fill={fill('paper')} />
                <path
                  stroke="#6744ee"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                  d="M32 31H67M32 41H51M32 51H44"
                />
                <path d="M54 67L50 87L61 82L70 89L73 67" fill="#5726f3" />
                <path d="M54 64L50 80L61 76L70 83L73 64" fill="white" />
                <circle cx="63.5" cy="58" r="18" fill="#6845ef" stroke="white" strokeWidth="3" />
                <path
                  d="M55 58L61 64L72 53"
                  stroke="white"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="4.5"
                  fill="none"
                />
              </g>
            </>
          )
        case 'safari':
          return (
            <>
              {bg('#fff')}
              {gradient('compass', ['#00c9ff', '#009cff', '#0065ff'])}
              <circle cx="50" cy="50" r="43" fill={fill('compass')} />
              <path d={compassTicks.join('')} stroke="white" strokeWidth="1.25" strokeLinecap="round" />
              <g transform={rotate(49)}>
                <path d="M50 7L44 50H56Z" fill="#ff442f" />
                <path d="M50 7V50H56Z" fill="#ff3325" />
                <path d="M50 93L44 50H56Z" fill="#fff" />
                <path d="M50 93V50H56Z" fill="#edf1f7" />
              </g>
            </>
          )
        case 'settings':
          return (
            <>
              {bg('#f1f1f3', '#bdbec2', '#8e8f94')}
              {gradient('steel', ['#e4e4e7', '#a5a5a9', '#ceced1'])}
              {gradient('dark', ['#151519', '#353539'])}
              <circle cx="50" cy="50" r="43.4" fill={fill('dark')} />
              <path d={rim} fill={fill('steel')} />
              <circle cx="50" cy="50" r="33" fill="none" stroke="#111114" strokeWidth="1.5" />
              <path d={wheel} fill={fill('steel')} />
              <circle cx="50" cy="50" r="27.6" fill={fill('steel')} stroke="#6e6f72" strokeWidth=".6" />
              <circle cx="50" cy="50" r="22.6" fill="#242428" stroke="#eee" strokeWidth="1" />
              <circle cx="50" cy="50" r="20.4" fill="none" stroke="#353539" strokeWidth="1" />
              {[90, 210, 330].map((angle) => (
                <path
                  key={angle}
                  transform={rotate(angle)}
                  fill={fill('steel')}
                  d="M44 27Q48 28 47.6 35L47 47H53L52.4 35Q52 28 56 27Z"
                />
              ))}
              <circle cx="50" cy="50" r="5.2" fill="#c6c6c9" />
              <circle cx="50" cy="50" r="2.65" fill="#2a2a2e" />
            </>
          )
        case 'photos':
          return (
            <>
              {bg('#fff')}
              {petals.map((colors, i) => gradient('p' + i, colors))}
              {petals.map((_, i) => (
                <rect
                  key={i}
                  transform={rotate(45 * i)}
                  x="36.8"
                  y="6.5"
                  width="26.4"
                  height="42.4"
                  rx="13.2"
                  fill={fill('p' + i)}
                  style={{ mixBlendMode: 'multiply' }}
                  opacity=".93"
                />
              ))}
            </>
          )
        case 'camera':
          return (
            <>
              {bg('#e6e6e9', '#929398')}
              <path
                fill="#2c2c2e"
                d="M14 35Q14 28 21 28H30Q33 28 35 25L38 22Q40 20 43 20H57Q60 20 62 22L65 25Q67 28 70 28H79Q86 28 86 35V70Q86 77 79 77H21Q14 77 14 70Z"
              />
              <circle cx="50" cy="52" r="14.7" fill="none" stroke="#bebec2" strokeWidth="3.7" />
              <circle cx="73.5" cy="38.5" r="3.4" fill="#ffde0a" />
            </>
          )
        case 'clock':
          return (
            <>
              {bg('#303033', '#141414')}
              <circle cx="50" cy="50" r="43.2" fill="white" />
              {Array.from({ length: 12 }, (_, i) => {
                const angle = (i * Math.PI) / 6
                return (
                  <text
                    key={i}
                    x={50 + 35 * Math.sin(angle)}
                    y={54.1 - 35 * Math.cos(angle)}
                    textAnchor="middle"
                    fontSize="11.7"
                    fontWeight="600"
                    fill="#141414"
                  >
                    {i || 12}
                  </text>
                )
              })}
              <g stroke="#141414" strokeLinecap="round" strokeWidth="3.8">
                <path d="M50 51V29" transform={rotate(date.getHours() * 30 + date.getMinutes() / 2)} />
                <path d="M50 51V13" transform={rotate(date.getMinutes() * 6 + date.getSeconds() / 10)} />
              </g>
              <circle cx="50" cy="50" r="3.5" fill="#171717" />
              <path
                d="M50 59V10"
                transform={rotate(date.getSeconds() * 6)}
                stroke="#ff8000"
                strokeWidth="1.4"
              />
              <circle cx="50" cy="50" r="2" fill="#ff8000" />
              <circle cx="50" cy="50" r=".85" fill="white" />
            </>
          )
        case 'calendar':
          return (
            <>
              {bg('white')}
              <text x="50" y="26" textAnchor="middle" fill="#ff3b30" fontWeight="600" fontSize="20">
                {days[date.getDay()]}
              </text>
              <text
                x="49"
                y="83"
                textAnchor="middle"
                fontFamily="'Segoe UI Light', 'Segoe UI', sans-serif"
                fontSize="65"
                fontWeight="300"
                letterSpacing="-2"
                fill="#202020"
              >
                {date.getDate()}
              </text>
            </>
          )
        case 'notes':
          return (
            <>
              {bg('#fff')}
              {gradient('yellow', ['#ffed49', '#ffc214'])}
              <path d="M0 0H100V26H0Z" fill={fill('yellow')} />
              <path d="M0 26H100M0 50H100M0 75H100" stroke="#e0e0e0" strokeWidth="1.6" />
              <path d="M0 27H100" stroke="#aaa" strokeWidth="1.1" />
              <path d="M0 30H100" strokeDasharray="2 2" stroke="#aaa" strokeWidth="1.25" />
            </>
          )
        case 'reminders':
          return (
            <>
              {bg('#fff')}
              {['#007aff', '#ff3b30', '#ff9500'].map((color, i) => (
                <g key={color} transform={`translate(0 ${26 + i * 24})`}>
                  <circle cx="21" cy="0" r="7.3" stroke={color} strokeWidth="1.6" fill="none" />
                  <circle cx="21" cy="0" r="4.9" fill={color} />
                  <path d="M39 0H85" stroke="#c7c7cc" strokeWidth="2.75" strokeLinecap="round" />
                </g>
              ))}
            </>
          )
        case 'calculator':
          return (
            <>
              {bg('#404042', '#171718')}
              <rect x="12" y="11" width="76" height="24" rx="6" fill="#aaa9ae" />
              <text x="82" y="30.5" fontSize="21" fill="white" textAnchor="end">
                0
              </text>
              {Array.from({ length: 12 }, (_, i) => (
                <circle
                  key={i}
                  cx={19.5 + (i % 4) * 20.3}
                  cy={48 + Math.floor(i / 4) * 17.9}
                  r="7.7"
                  fill={i % 4 === 3 ? '#ff9900' : '#66666b'}
                />
              ))}
              <path
                d="M77 45L83 51M77 51L83 45M80 62V70M76 66H84M76 82H84M76 86H84"
                stroke="white"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </>
          )
        case 'files':
          return (
            <>
              {bg('white')}
              {gradient('folder', ['#65d3ff', '#0094f4'])}
              <path
                fill="#1286ec"
                d="M11 30Q11 23 18 23H35Q39 23 42 26L46 30H82Q89 30 89 37V69Q89 76 82 76H18Q11 76 11 69Z"
              />
              <rect x="14" y="34" width="72" height="35" rx="5" fill="#a2ddff" />
              <rect x="14" y="37" width="72" height="35" rx="5" fill="white" />
              <rect x="11" y="40" width="78" height="38" rx="6" fill={fill('folder')} />
            </>
          )
        case 'music':
          return (
            <>
              {bg('#ff6074', '#fa233b')}
              <path
                fill="white"
                d="M35 25Q35 22 38 21.4L69.8 15Q74 14 74 18V65Q74 74 65 76Q54.6 78.2 54.6 70Q54.6 63.2 62.3 61.7L68 60.4Q70.2 60 70.2 57V33Q70.2 31 68 31.5L40.9 37Q38.7 37.4 38.7 39.6V72Q38.7 81 30 83Q19 85.4 19 77Q19 70.5 26.6 68.8L32.7 67.5Q35 67 35 64.7Z"
              />
            </>
          )
        case 'mail':
          return (
            <>
              {bg('#166ef7', '#1bcaff')}
              <g fill="white">
                <path d="M17 28Q18 27 21 27H79Q82 27 83 28L54 55.4Q50 59 46 55.4Z" />
                <path d="M14.7 30L35.5 50L14.9 70Q14 69 14 66V34Q14 31 14.7 30M85.3 30L64.5 50L85.1 70Q86 69 86 66V34Q86 31 85.3 30" />
                <path d="M17 72L37.8 52L44 58Q50 63.5 56 58L62.2 52L83 72Q82 73 79 73H21Q18 73 17 72" />
              </g>
            </>
          )
        case 'phone':
          return (
            <>
              {bg('#65fa82', '#02b921')}
              <path
                fill="white"
                d="M25 18Q30 15 33 20L40 32Q42 35 39 39L36.7 42Q35 44 37.5 47.5Q44 57 53 62.7Q56 64.6 58.7 62.8L62.7 60Q66 57.8 69.4 60L81 67Q85 69.7 81.6 75L79 78.7Q75.6 84.1 68.5 82Q53 78.4 37 63Q22 48 18.4 33Q15.8 25 21 21Z"
              />
            </>
          )
        case 'messages':
          return (
            <>
              {bg('#65fa82', '#02b921')}
              <path
                fill="white"
                d="M50 17.5C70.5 17.5 87 31 87 48.3S70.5 79 50 79Q45 79 40.6 77.9Q33 82.5 24.5 83Q30 78.9 31.8 75C20.8 69.6 13 60 13 48.3S26.4 17.5 50 17.5"
              />
            </>
          )
        case 'contacts':
          return (
            <>
              {bg('#dbdbdf', '#c5c5ca')}
              {['#40c6fb', '#ff9d27', '#5dd667', '#ff4554'].map((color, i) => (
                <rect key={color} x="87" y={i * 25} width="13" height="25" fill={color} />
              ))}
              <circle cx="44" cy="50" r="34" fill="#99999f" />
              <circle cx="44" cy="40" r="12.6" fill="#eeeef0" />
              <path fill="#eeeef0" d="M21.6 68C22 50 66 50 66.4 68Q44 91 21.6 68" />
            </>
          )
        case 'maps':
          return (
            <>
              {bg('#f2f2f2')}
              <path fill="#38cf67" d="M0 0H100V76L52 46L35 31L0 10Z" />
              <path d="M0 0H24V26L0 10Z" fill="#45f378" />
              <path d="M0 39L31 59V100H0Z" fill="#f388bd" />
              <path d="M49 73L95 100H49Z" fill="#ffcf14" />
              <path d="M38 0V100M70 0Q72 28 100 30" fill="none" stroke="#fff" strokeWidth="30" />
              <path d="M38 0V57" fill="none" stroke="#0b92fc" strokeWidth="21" />
              <path d="M70 0Q72 28 100 30" fill="none" stroke="#c0c2c2" strokeWidth="15" />
              <circle cx="38" cy="62" r="24" fill="#7a8290" opacity=".32" />
              <circle cx="38" cy="60" r="23" fill="#0986ff" stroke="#fff" strokeWidth="4" />
              <path d="M37 46Q38 43 39 46L48 73L38 64L28 73Z" fill="white" />
            </>
          )
        case 'weather':
          return (
            <>
              {bg('#0864e5', '#56bbff')}
              {gradient('sun', ['#ffd41b', '#ff9d00'])}
              <circle cx="35.5" cy="39.4" r="16.6" fill={fill('sun')} />
              <path
                fill="white"
                fillOpacity=".95"
                d="M36 74Q22 74 22 61Q22 50 34 48A19.2 19.2 0 0 1 71.7 46A14 14 0 0 1 71.7 74Z"
              />
            </>
          )
        case 'shortcuts':
          return (
            <>
              {bg('#171841', '#070928')}
              {gradient('lower', ['#1e6cff', '#20edef'], 0.7, 1)}
              {gradient('upper', ['#ff255a', '#df52cd'], 0.5, 1)}
              <path
                d="M45 38Q50 35 55 38L84 56Q91 61 84 66L55 84Q50 87 45 84L16 66Q9 61 16 56Z"
                fill={fill('lower')}
              />
              <path
                d="M45 16Q50 13 55 16L84 34Q91 39 84 44L55 62Q50 65 45 62L16 44Q9 39 16 34Z"
                fill={fill('upper')}
                opacity=".94"
              />
            </>
          )
        case 'appstore':
          return (
            <>
              {bg('#17dffc', '#1956f0')}
              <g stroke="#fff" strokeWidth="9.3" strokeLinecap="round">
                <path
                  d="M44.3 22.5L50 32.5M55.7 22.5L32.8 62.3M19 62.5H53M25.4 75.5L27.7 71.4M59.2 39L80 75.5M73.1 62.5H85"
                  transform="translate(-2)"
                />
              </g>
            </>
          )
        default:
          return (
            <>
              {bg('#b8c7e5', '#647597')}
              <text x="50" y="68" textAnchor="middle" fontSize="53" fill="white" fontWeight="600">
                {id.charAt(0).toUpperCase()}
              </text>
            </>
          )
      }
    }
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="ios-app-icon"
        style={{
          display: 'block',
          flexShrink: 0,
          isolation: 'isolate',
          pointerEvents: 'none',
          fontFamily: "'Segoe UI',sans-serif",
        }}
      >
        <defs>
          <clipPath id={key + 'clip'}>
            <path d={squircle} />
          </clipPath>
        </defs>
        <g clipPath={fill('clip')}>{artwork()}</g>
      </svg>
    )
  },
  (a, b) =>
    a.id === b.id &&
    a.size === b.size &&
    ((a.id !== 'clock' && a.id !== 'calendar') || a.date?.getTime() === b.date?.getTime()),
)
