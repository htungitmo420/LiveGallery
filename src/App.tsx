import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import { AlbumViewer } from './components/AlbumViewer'
import { LandingPage } from './components/LandingPage'
import { SnowfallOverlay } from './components/SnowfallOverlay'
import { ErrorState, LoadingState } from './components/StatusViews'
import { SuiteTransitionVeil } from './components/SuiteSwitcher'
import { type ThemeMode, useTheme } from './hooks/useTheme'
import { LocaleProvider } from './i18n/LocaleContext'
import { localizeErrorMessage } from './i18n/core'
import { useLocale } from './i18n/useLocale'
import { fetchAlbum, getShareCodeFromPath, type GalleryAlbum } from './lib/gallery'
import {
  buildBoothAppUrl,
  consumeSuiteArrival,
  preconnectSuiteOrigin,
  prefersReducedMotion,
  SUITE_TRANSITION_MS,
} from './lib/suiteLinks'

const loadDiyStudio = () =>
  import('./components/DiyPhotoboothStudio').then((mod) => ({ default: mod.DiyPhotoboothStudio }))
const DiyPhotoboothStudio = lazy(loadDiyStudio)
const loadEventAnalytics = () =>
  import('./components/EventAnalyticsPage').then((mod) => ({ default: mod.EventAnalyticsPage }))
const EventAnalyticsPage = lazy(loadEventAnalytics)

function isCreateRoute(pathname: string): boolean {
  return pathname === '/create' || pathname === '/create/'
}

function isStatsRoute(pathname: string): boolean {
  return (
    pathname === '/stats'
    || pathname === '/stats/'
    || pathname === '/analytics'
    || pathname === '/analytics/'
  )
}

function AlbumRoute({
  code,
  theme,
  onToggleTheme,
  boothUrl,
  switchingToBooth,
  arrivedFromBooth,
  onSwitchToBooth,
}: {
  code: string
  theme: ThemeMode
  onToggleTheme: () => void
  boothUrl: string
  switchingToBooth: boolean
  arrivedFromBooth: boolean
  onSwitchToBooth: () => void
}) {
  const { locale, messages } = useLocale()
  const [album, setAlbum] = useState<GalleryAlbum | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetchAlbum(code, controller.signal)
      .then(setAlbum)
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason.message : '')
      })
    return () => controller.abort()
  }, [code])

  const refresh = useCallback(async () => {
    const next = await fetchAlbum(code, undefined, { bypassCache: true })
    setAlbum(next)
    return next
  }, [code])

  if (error) {
    return (
      <ErrorState
        code={code}
        message={localizeErrorMessage(error, locale) || messages.status.fallbackLoadError}
        onToggleTheme={onToggleTheme}
        theme={theme}
      />
    )
  }
  if (!album) return <LoadingState code={code} onToggleTheme={onToggleTheme} theme={theme} />
  return (
    <AlbumViewer
      album={album}
      arrivedFromBooth={arrivedFromBooth}
      boothUrl={boothUrl}
      onRefresh={refresh}
      onSwitchToBooth={onSwitchToBooth}
      onToggleTheme={onToggleTheme}
      switchingToBooth={switchingToBooth}
      theme={theme}
    />
  )
}

function LiveGalleryApp() {
  const { locale, messages } = useLocale()
  const [theme, toggleTheme] = useTheme()
  const [pathname, setPathname] = useState(() => window.location.pathname)
  const [arrivedFromBooth] = useState(() => consumeSuiteArrival('booth'))
  const [veilMode, setVeilMode] = useState<'idle' | 'leaving' | 'arriving'>(() =>
    arrivedFromBooth ? 'arriving' : 'idle',
  )
  const switchTimerRef = useRef<number | null>(null)
  const boothUrl = buildBoothAppUrl({ locale, theme, from: 'gallery' })

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname)
    const onPageShow = () => {
      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current)
        switchTimerRef.current = null
      }
      setVeilMode((current) => (current === 'leaving' ? 'idle' : current))
    }
    window.addEventListener('popstate', onPopState)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [])

  useEffect(() => {
    if (veilMode !== 'arriving') return
    const timer = window.setTimeout(() => setVeilMode('idle'), 300)
    return () => window.clearTimeout(timer)
  }, [veilMode])

  useEffect(() => {
    const timer = window.setTimeout(() => preconnectSuiteOrigin(boothUrl), 1200)
    return () => window.clearTimeout(timer)
  }, [boothUrl])

  useEffect(
    () => () => {
      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current)
      }
    },
    [],
  )

  const switchToBooth = useCallback(() => {
    if (veilMode === 'leaving') return
    preconnectSuiteOrigin(boothUrl)
    if (prefersReducedMotion()) {
      window.location.assign(boothUrl)
      return
    }
    setVeilMode('leaving')
    switchTimerRef.current = window.setTimeout(() => {
      switchTimerRef.current = null
      window.location.assign(boothUrl)
    }, SUITE_TRANSITION_MS)
  }, [boothUrl, veilMode])

  const navigate = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath)
    }
    setPathname(nextPath)
  }, [])

  const shareCode = getShareCodeFromPath(pathname)
  const snowOverlay = theme === 'winter' ? <SnowfallOverlay /> : null
  const suiteVeil = <SuiteTransitionVeil mode={veilMode} />

  if (shareCode) {
    return (
      <>
        {snowOverlay}
        <AlbumRoute
          arrivedFromBooth={arrivedFromBooth}
          boothUrl={boothUrl}
          code={shareCode}
          onSwitchToBooth={switchToBooth}
          onToggleTheme={toggleTheme}
          switchingToBooth={veilMode === 'leaving'}
          theme={theme}
        />
        {suiteVeil}
      </>
    )
  }

  if (isCreateRoute(pathname)) {
    return (
      <>
        {snowOverlay}
        <Suspense
          fallback={(
            <div className="status-card" style={{ margin: '48px auto' }}>
              <div className="film-loader" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
              <h1>{messages.diy.openingStudio}</h1>
            </div>
          )}
        >
          <DiyPhotoboothStudio
            onBackHome={() => navigate('/')}
            onToggleTheme={toggleTheme}
            theme={theme}
          />
        </Suspense>
        {suiteVeil}
      </>
    )
  }

  if (isStatsRoute(pathname)) {
    return (
      <>
        {snowOverlay}
        <Suspense
          fallback={(
            <div className="status-card" style={{ margin: '48px auto' }}>
              <div className="film-loader" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
              <h1>{messages.stats.openingStats}</h1>
            </div>
          )}
        >
          <EventAnalyticsPage
            onBackHome={() => navigate('/')}
            onToggleTheme={toggleTheme}
            theme={theme}
          />
        </Suspense>
        {suiteVeil}
      </>
    )
  }

  return (
    <>
      {snowOverlay}
      <LandingPage
        arrivedFromBooth={arrivedFromBooth}
        boothUrl={boothUrl}
        onOpenCreate={() => navigate('/create')}
        onOpenStats={() => navigate('/stats')}
        onPrefetchCreate={() => void loadDiyStudio()}
        onPrefetchStats={() => void loadEventAnalytics()}
        onSwitchToBooth={switchToBooth}
        onToggleTheme={toggleTheme}
        switchingToBooth={veilMode === 'leaving'}
        theme={theme}
      />
      {suiteVeil}
    </>
  )
}

export default function App() {
  return (
    <LocaleProvider>
      <LiveGalleryApp />
    </LocaleProvider>
  )
}
