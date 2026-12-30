import { useMemo, useState } from 'preact/hooks'
import { dayKey, dayMs, type Daily } from './model.ts'
import { fmt } from './ui.tsx'

const size = 16
const wefts = [[], [8], [4, 12], [3, 8, 13], [2, 6, 10, 14]]
function Threads({ level }: { level: number }) {
  return (
    <>
      {[2, 6, 10, 14].map((x) => (
        <path d={`M${x} 0V${size}`} stroke="var(--warp)" stroke-width="1.2" />
      ))}
      {wefts[level].map((y, index) => (
        // Alternate rows start half a step later, so each weft passes over one warp and under the next.
        <path
          d={`M${index % 2 ? -4 : 0} ${y}H${size}`}
          stroke="var(--thread)"
          stroke-width="2.9"
          stroke-dasharray="5.2 2.8"
        />
      ))}
    </>
  )
}
export function Cloth({ days, target }: { days: Record<string, Daily>; target: number }) {
  const weeks = 52
  const [hover, setHover] = useState<number>()
  const today = new Date()
  const row = (today.getDay() + 6) % 7
  const cells = useMemo(
    () =>
      Array.from({ length: weeks * 7 }, (_, index) => {
        const offset = (weeks - 1) * 7 + row - index
        if (offset < 0) return
        const stamp = Date.now() - offset * dayMs,
          english = days[dayKey(stamp)]?.english || 0,
          share = english / Math.max(1, target)
        return {
          stamp,
          english,
          level: !english ? 0 : share < 0.25 ? 1 : share < 0.6 ? 2 : share < 1 ? 3 : 4,
        }
      }),
    [days, target, row],
  )
  const read = cells.filter((cell) => cell?.english).length
  const months = Array.from({ length: weeks }, (_, week) => {
    const date = new Date(Date.now() - ((weeks - 1 - week) * 7 + row) * dayMs)
    return date.getDate() <= 7 ? { week, label: `${date.getMonth() + 1}月` } : undefined
  }).filter((month) => month && month.week < weeks - 1)
  const picked = hover === undefined ? undefined : cells[hover]
  return (
    <figure class="cloth">
      <div class="cloth-frame">
        <svg
          role="img"
          aria-label={`过去一年有 ${read} 天读过英语`}
          viewBox={`0 0 ${weeks * size} ${7 * size + 14}`}
          fill="none"
          onMouseMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            const scale = (weeks * size) / box.width
            const week = Math.floor(((event.clientX - box.left) * scale) / size),
              day = Math.floor(((event.clientY - box.top) * scale) / size)
            const index = week * 7 + day
            setHover(day < 7 && cells[index] ? index : undefined)
          }}
          onMouseLeave={() => setHover(undefined)}
        >
          <defs>
            {wefts.map((_, level) => (
              <pattern id={`weft-${level}`} width={size} height={size} patternUnits="userSpaceOnUse">
                <Threads level={level} />
              </pattern>
            ))}
          </defs>
          {cells.map((cell, index) =>
            cell ? (
              <rect
                x={Math.floor(index / 7) * size}
                y={(index % 7) * size}
                width={size}
                height={size}
                fill={`url(#weft-${cell.level})`}
              />
            ) : null,
          )}
          {(hover !== undefined || cells[(weeks - 1) * 7 + row]) && (
            <rect
              x={Math.floor((hover ?? (weeks - 1) * 7 + row) / 7) * size + 0.75}
              y={((hover ?? row) % 7) * size + 0.75}
              width={size - 1.5}
              height={size - 1.5}
              stroke="var(--ink)"
              stroke-width="1.5"
            />
          )}
          {months.map((month) => (
            <text x={month!.week * size} y={7 * size + 12}>
              {month!.label}
            </text>
          ))}
        </svg>
      </div>
      <figcaption class="cloth-caption">
        <span>
          {picked
            ? `${new Date(picked.stamp).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })} · ${picked.english ? `读到 ${fmt(picked.english)} 个英语词` : '没有阅读记录'}`
            : read
              ? `一格是一天，读得越多织得越密。过去一年织了 ${read} 天。`
              : '经线已经备好。读一点英语，这里就会织上第一根线。'}
        </span>
        <span class="cloth-scale" aria-hidden="true">
          少
          {wefts.slice(1).map((_, level) => (
            <svg viewBox={`0 0 ${size} ${size}`} fill="none">
              <Threads level={level + 1} />
            </svg>
          ))}
          多
        </span>
      </figcaption>
    </figure>
  )
}
