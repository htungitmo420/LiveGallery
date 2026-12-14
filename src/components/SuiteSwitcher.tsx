import { type MouseEvent, useEffect, useState } from 'react'
import { useLocale } from '../i18n/useLocale'
import { isModifiedClick, preconnectSuiteOrigin, type SuiteAppId } from '../lib/suiteLinks'
import { CameraMark, ViewfinderCorners } from './Chrome'

export function SuiteModeDial({
  boothUrl,
  switching,
  arrivedFromBooth = false,
  compact = false,
  onSwitchToBooth,
}: {
  boothUrl: string
  switching: boolean
  arrivedFromBooth?: boolean
  compact?: boolean
  onSwitchToBooth: () => void
}) {
  const { messages } = useLocale()
  const [settled, setSettled] = useState(!arrivedFromBooth)

  useEffect(() => {
    if (!arrivedFromBooth) return
    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => setSettled(true))
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [arrivedFromBooth])

  const visualActive: SuiteAppId = switching || !settled ? 'booth' : 'gallery'

  const handleBoothClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (isModifiedClick(event)) return
    event.preventDefault()
    onSwitchToBooth()
  }

  return (
    <nav
      aria-label={messages.landing.suiteNavAria}
      className={compact ? 'suite-dial suite-dial--compact' : 'suite-dial'}
      data-active={visualActive}
    >
      <span aria-hidden="true" className="suite-dial__thumb" />
      <a
        aria-label={messages.landing.openBoothAria}
        className={visualActive === 'booth' ? 'suite-dial__item is-active' : 'suite-dial__item'}
        href={boothUrl}
        onClick={handleBoothClick}
        onFocus={() => preconnectSuiteOrigin(boothUrl)}
        onPointerEnter={() => preconnectSuiteOrigin(boothUrl)}
        title={messages.landing.openBoothAria}
      >
        <span>{messages.landing.boothModeLabel}</span>
      </a>
      <span
        aria-current="page"
        className={visualActive === 'gallery' ? 'suite-dial__item is-active' : 'suite-dial__item'}
      >
        <span>{messages.landing.galleryModeLabel}</span>
      </span>
    </nav>
  )
}

export function SuiteTransitionVeil({
  mode,
}: {
  mode: 'idle' | 'leaving' | 'arriving'
}) {
  const { messages } = useLocale()
  if (mode === 'idle') return null

  return (
    <div
      aria-hidden={mode === 'arriving'}
      aria-live="polite"
      className={`suite-veil suite-veil--${mode}`}
      role={mode === 'leaving' ? 'status' : undefined}
    >
      <div className="suite-veil__frame">
        <ViewfinderCorners />
        <span className="suite-veil__mark" aria-hidden="true">
          <CameraMark size={26} />
        </span>
        <strong className="suite-veil__title">ITMOment</strong>
        <span className="suite-veil__subtitle">
          {mode === 'leaving' ? messages.landing.switchingToBooth : 'GALLERY'}
        </span>
        {mode === 'leaving' && (
          <span className="suite-veil__bar" aria-hidden="true">
            <i />
          </span>
        )}
      </div>
    </div>
  )
}
