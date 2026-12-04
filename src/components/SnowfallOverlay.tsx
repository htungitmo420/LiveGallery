import { useEffect, useRef } from 'react'

interface Snowflake {
  x: number
  y: number
  radius: number
  speedY: number
  swayAmp: number
  swaySpeed: number
  phase: number
  opacity: number
  tint: string
}

function createFlakes(width: number, height: number): Snowflake[] {
  const count = Math.min(64, Math.max(26, Math.round(width / 24)))
  const flakes: Snowflake[] = []
  for (let i = 0; i < count; i += 1) {
    const depth = Math.random()
    const radius = 1.0 + depth * 1.9
    flakes.push({
      x: Math.random() * width,
      y: Math.random() * height,
      radius,
      speedY: 18 + depth * 42,
      swayAmp: 6 + depth * 14,
      swaySpeed: 0.45 + Math.random() * 0.75,
      phase: Math.random() * Math.PI * 2,
      opacity: 0.34 + depth * 0.56,
      tint: i % 5 === 0 ? '214, 236, 255' : '255, 255, 255',
    })
  }
  return flakes
}

export function SnowfallOverlay({ paused = false }: { paused?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    let flakes = createFlakes(width, height)
    let rafId = 0
    let lastTime = performance.now()
    let elapsed = 0

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      flakes = createFlakes(width, height)
    }

    const draw = () => {
      ctx.clearRect(0, 0, width, height)
      for (let i = 0; i < flakes.length; i += 1) {
        const flake = flakes[i]
        const driftX = flake.x + Math.sin(elapsed * flake.swaySpeed + flake.phase) * flake.swayAmp
        ctx.beginPath()
        ctx.arc(driftX, flake.y, flake.radius, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${flake.tint}, ${flake.opacity})`
        ctx.fill()
      }
    }

    resize()
    draw()

    if (reducedMotion || paused) {
      window.addEventListener('resize', resize)
      return () => {
        window.removeEventListener('resize', resize)
        canvas.width = 0
        canvas.height = 0
      }
    }

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = 0
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
      lastTime = now
      elapsed += dt

      for (let i = 0; i < flakes.length; i += 1) {
        const flake = flakes[i]
        flake.y += flake.speedY * dt
        if (flake.y - flake.radius > height) {
          flake.y = -flake.radius - Math.random() * 12
          flake.x = Math.random() * width
        }
      }
      draw()
      rafId = window.requestAnimationFrame(tick)
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId)
          rafId = 0
        }
      } else if (!rafId) {
        lastTime = performance.now()
        rafId = window.requestAnimationFrame(tick)
      }
    }

    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibilityChange)
    rafId = window.requestAnimationFrame(tick)

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      canvas.width = 0
      canvas.height = 0
    }
  }, [paused])

  return (
    <>
      <canvas aria-hidden="true" className="snowfall-overlay" ref={canvasRef} />
      <div aria-hidden="true" className="winter-corners">
        <div className="winter-corner winter-corner--left">
          <svg className="winter-tree" viewBox="0 0 96 118" fill="none">
            {/* Soft snow mound */}
            <ellipse cx="48" cy="112" rx="42" ry="9" fill="#e6f2ff" fillOpacity="0.92" />
            <ellipse cx="48" cy="114" rx="36" ry="6" fill="#ffffff" />
            {/* Trunk */}
            <rect x="42" y="92" width="12" height="19" rx="2.5" fill="#6b4b35" />
            {/* Bottom tier */}
            <path d="M48 48L14 96H82L48 48Z" fill="#1f5c47" />
            <path d="M48 48L24 82C33 85 41 81 48 84C55 81 63 85 72 82L48 48Z" fill="#277359" />
            {/* Snow trim on bottom tier */}
            <path d="M21 86C28 90 36 87 43 91C50 88 57 92 64 89C70 91 75 88 79 86L82 96H14L21 86Z" fill="#eef6ff" fillOpacity="0.22" />
            {/* Middle tier */}
            <path d="M48 29L20 71H76L48 29Z" fill="#236b52" />
            <path d="M29 59C35 63 42 60 48 63C54 60 61 63 67 59L48 29L29 59Z" fill="#2c8062" />
            {/* Top tier */}
            <path d="M48 13L27 46H69L48 13Z" fill="#2b7e60" />
            {/* Snow dusting on tree tips */}
            <path d="M48 13L38 29C42 31 45 29 48 31C51 29 54 31 58 29L48 13Z" fill="#f3f9ff" />
            <path d="M27 46L33 41C38 44 43 42 48 45C53 42 58 44 63 41L69 46H27Z" fill="#eaf4ff" fillOpacity="0.88" />
            <path d="M20 71L27 65C34 69 41 66 48 70C55 66 62 69 69 65L76 71H20Z" fill="#eaf4ff" fillOpacity="0.82" />
            {/* Star topper */}
            <path d="M48 3L50.4 8.2L56 8.9L51.9 12.7L53 18.2L48 15.5L43 18.2L44.1 12.7L40 8.9L45.6 8.2L48 3Z" fill="#ffd970" />
            {/* Subtle twinkling fairy lights */}
            <circle className="winter-light winter-light--1" cx="41" cy="39" r="2.2" fill="#ffd970" />
            <circle className="winter-light winter-light--2" cx="56" cy="53" r="2.2" fill="#8fd3ff" />
            <circle className="winter-light winter-light--3" cx="35" cy="61" r="2.2" fill="#ff8e8e" />
            <circle className="winter-light winter-light--2" cx="51" cy="77" r="2.4" fill="#ffd970" />
            <circle className="winter-light winter-light--1" cx="63" cy="84" r="2.2" fill="#8fd3ff" />
            <circle className="winter-light winter-light--3" cx="32" cy="85" r="2.2" fill="#ff8e8e" />
          </svg>
        </div>

        <div className="winter-corner winter-corner--right">
          <svg className="winter-snowman" viewBox="0 0 88 104" fill="none">
            {/* Soft snow mound */}
            <ellipse cx="44" cy="98" rx="38" ry="8" fill="#e6f2ff" fillOpacity="0.92" />
            <ellipse cx="44" cy="100" rx="32" ry="5.5" fill="#ffffff" />
            {/* Twig arms */}
            <path d="M24 62L9 51M14 55L10 47M15 56L8 56" stroke="#78563c" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M64 62L79 51M74 55L78 47M73 56L80 56" stroke="#78563c" strokeWidth="2.4" strokeLinecap="round" />
            {/* Lower snowball */}
            <circle cx="44" cy="74" r="22" fill="#edf5ff" />
            <path d="M26 70C26 83 36 93 49 94C58 93 66 84 66 74C66 63 58 55 48 53C56 59 58 72 52 82C46 90 33 88 26 70Z" fill="#d5e7fa" fillOpacity="0.65" />
            {/* Upper snowball (head) */}
            <circle cx="44" cy="43" r="15.5" fill="#f7fbff" />
            <path d="M32 45C34 54 43 58 51 56C56 54 59 49 59.5 43C58 50 51 54 44 54C38 54 34 50 32 45Z" fill="#d5e7fa" fillOpacity="0.6" />
            {/* Cozy scarf */}
            <path d="M30 53.5C36 57.5 52 57.5 58 53.5C59.5 56 59 59.5 57 60.5C50 63.5 38 63.5 31 60.5C29 59.5 28.5 56 30 53.5Z" fill="#d9534f" />
            <path d="M50 58L55 72L47.5 73.5L44 60Z" fill="#c23f3c" />
            <path d="M34 57.5H54" stroke="#ffd970" strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
            {/* Buttons */}
            <circle cx="44" cy="69" r="2" fill="#232a36" />
            <circle cx="44" cy="77" r="2" fill="#232a36" />
            <circle cx="44" cy="85" r="2" fill="#232a36" />
            {/* Eyes, smile, carrot nose */}
            <circle cx="38.5" cy="39.5" r="1.9" fill="#1e2430" />
            <circle cx="49.5" cy="39.5" r="1.9" fill="#1e2430" />
            <circle cx="34.5" cy="44" r="2.2" fill="#f49a9a" fillOpacity="0.55" />
            <circle cx="53.5" cy="44" r="2.2" fill="#f49a9a" fillOpacity="0.55" />
            <path d="M44 42L54 44.5L44 46.2Z" fill="#f28c38" />
            <path d="M38.5 48.2C40.5 50.4 47.5 50.4 49.5 48.2" stroke="#2a3140" strokeWidth="1.6" strokeLinecap="round" />
            {/* Winter top hat with snow rim */}
            <rect x="29" y="25" width="30" height="4.2" rx="2.1" fill="#242b38" />
            <path d="M34 11C34 9.5 35.2 8.5 36.8 8.5H51.2C52.8 8.5 54 9.5 54 11L55 25.5H33L34 11Z" fill="#2c3546" />
            <rect x="33.5" y="21" width="21" height="3.5" fill="#d9534f" />
            <path d="M35 9.5C39 7.5 49 7.5 53 9.5C52 12 48 12.5 44 12C40 12.5 36 12 35 9.5Z" fill="#f4f9ff" />
          </svg>
        </div>
      </div>
    </>
  )
}
