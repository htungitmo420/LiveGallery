import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import type { ThemeMode } from '../hooks/useTheme'
import { getIntlLocaleTag } from '../i18n/core'
import { useLocale } from '../i18n/useLocale'
import {
  AnalyticsAuthError,
  buildAnalyticsCsv,
  buildAnalyticsRecapText,
  computeAnalyticsMetrics,
  fetchEventAnalytics,
  formatStorageBytes,
  type AnalyticsBreakdownItem,
  type AnalyticsRange,
  type EventAnalyticsSummary,
} from '../lib/analytics'
import type { DiyFilterId, DiyLayoutId } from '../lib/diy/types'
import { padFrame } from '../lib/format'
import { BrandLogo, Icon, LanguageSwitch, ThemeToggleButton, ViewfinderCorners } from './Chrome'

const PASSCODE_STORAGE_KEY = 'itmoment-analytics-passcode'
const RANGE_OPTIONS: readonly AnalyticsRange[] = ['1d', '7d', '30d', 'all']

function readStoredPasscode(): string {
  try {
    return sessionStorage.getItem(PASSCODE_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveStoredPasscode(value: string): void {
  try {
    if (value) {
      sessionStorage.setItem(PASSCODE_STORAGE_KEY, value)
    } else {
      sessionStorage.removeItem(PASSCODE_STORAGE_KEY)
    }
  } catch {
    /* Ignore storage limits. */
  }
}

function formatUpdatedTime(iso: string, locale: 'vi' | 'en' | 'ru'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(getIntlLocaleTag(locale), {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    hour12: false,
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

function formatTimelineAxisLabel(bucket: string, range: AnalyticsRange): string {
  if (range === '1d') return bucket
  const parts = bucket.split('-')
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`
  }
  return bucket
}

function BreakdownCard({
  title,
  items,
  emptyLabel,
  resolveLabel,
}: {
  title: string
  items: readonly AnalyticsBreakdownItem[]
  emptyLabel: string
  resolveLabel: (id: string) => string
}) {
  const total = items.reduce((sum, item) => sum + item.count, 0)

  return (
    <section className="stats-card stats-breakdown">
      <div className="stats-card__head">
        <h2>{title}</h2>
        <span className="stats-mono">{total > 0 ? total.toLocaleString() : '0'}</span>
      </div>
      {items.length === 0 ? (
        <p className="stats-empty">{emptyLabel}</p>
      ) : (
        <ul className="stats-bars">
          {items.map((item) => {
            const pct = total > 0 ? Math.round((item.count / total) * 100) : 0
            return (
              <li className="stats-bars__row" key={item.id}>
                <div className="stats-bars__meta">
                  <span className="stats-bars__name">{resolveLabel(item.id)}</span>
                  <span className="stats-bars__value">
                    <strong>{item.count.toLocaleString()}</strong>
                    <span>{pct}%</span>
                  </span>
                </div>
                <div className="stats-bars__track" aria-hidden="true">
                  <span style={{ width: `${Math.max(4, pct)}%` }} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function EventAnalyticsPage({
  theme,
  onToggleTheme,
  onBackHome,
}: {
  theme: ThemeMode
  onToggleTheme: () => void
  onBackHome: () => void
}) {
  const { locale, messages } = useLocale()
  const [range, setRange] = useState<AnalyticsRange>('30d')
  const [passcode, setPasscode] = useState(readStoredPasscode)
  const [passcodeInput, setPasscodeInput] = useState('')
  const [authRequired, setAuthRequired] = useState(false)
  const [summary, setSummary] = useState<EventAnalyticsSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [copiedRecap, setCopiedRecap] = useState(false)

  const loadAnalytics = useCallback(
    async (
      targetRange: AnalyticsRange,
      targetPasscode: string,
      options?: { bypassCache?: boolean; signal?: AbortSignal },
    ) => {
      const isRefresh = summary !== null
      if (isRefresh) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }
      setError('')

      try {
        const data = await fetchEventAnalytics({
          range: targetRange,
          passcode: targetPasscode,
          bypassCache: options?.bypassCache,
          signal: options?.signal,
        })
        setSummary(data)
        setAuthRequired(false)
      } catch (reason: unknown) {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        if (reason instanceof AnalyticsAuthError) {
          setAuthRequired(true)
          setSummary(null)
          setError(targetPasscode ? reason.message : '')
          if (targetPasscode) {
            saveStoredPasscode('')
          }
        } else {
          setError(reason instanceof Error ? reason.message : messages.stats.loadError)
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [messages.stats.loadError, summary],
  )

  useEffect(() => {
    const controller = new AbortController()
    void loadAnalytics(range, passcode, { signal: controller.signal })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, passcode])

  const metrics = useMemo(
    () => (summary ? computeAnalyticsMetrics(summary.overview) : null),
    [summary],
  )

  const timelineMax = useMemo(() => {
    if (!summary) return 1
    let maxVal = 0
    for (const point of summary.timeline) {
      const total = point.albums + point.downloads + point.stories
      if (total > maxVal) maxVal = total
    }
    return Math.max(1, maxVal)
  }, [summary])

  const hasTimelineActivity = useMemo(
    () =>
      Boolean(
        summary?.timeline.some(
          (point) => point.albums > 0 || point.downloads > 0 || point.stories > 0 || point.opens > 0,
        ),
      ),
    [summary],
  )

  const handlePasscodeSubmit = (event: FormEvent) => {
    event.preventDefault()
    const clean = passcodeInput.trim()
    if (!clean) return
    saveStoredPasscode(clean)
    setPasscode(clean)
    setPasscodeInput('')
  }

  const handleCopyRecap = async () => {
    if (!summary) return
    try {
      const text = buildAnalyticsRecapText(summary, messages.stats.ranges[summary.range])
      await navigator.clipboard.writeText(text)
      setCopiedRecap(true)
      window.setTimeout(() => setCopiedRecap(false), 1800)
    } catch {
      setCopiedRecap(false)
    }
  }

  const handleExportCsv = () => {
    if (!summary) return
    const csv = buildAnalyticsCsv(summary)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `itmoment-analytics-${summary.range}-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const resolveLayoutLabel = (id: string) => {
    const known = messages.diy.layouts[id as DiyLayoutId]
    return known ? known.name : id
  }

  const resolveFilterLabel = (id: string) => {
    const known = messages.diy.filters[id as DiyFilterId]
    return known ?? id
  }

  const resolveLocaleLabel = (id: string) => {
    if (id === 'vi') return 'Tiếng Việt (VI)'
    if (id === 'en') return 'English (EN)'
    if (id === 'ru') return 'Русский (RU)'
    return id.toUpperCase()
  }

  const resolveFrameCategory = (category: string) => {
    if (category === '20-10') return messages.diy.frameCategories['20-10']
    if (category === 'cultural-festival') return messages.diy.frameCategories['cultural-festival']
    return ''
  }

  const totalFrameUses = summary
    ? summary.topFrames.reduce((sum, item) => sum + item.count, 0)
    : 0

  return (
    <div className="stats-shell">
      <header className="stats-header">
        <div className="stats-header__brand">
          <BrandLogo compact hideSubtitle />
          <span className="header-divider" aria-hidden="true">/</span>
          <span className="stats-header__tag">{messages.stats.pageTag}</span>
        </div>

        <div className="stats-header__actions">
          <LanguageSwitch compact />
          <ThemeToggleButton compact onToggle={onToggleTheme} theme={theme} />
          <button
            className="icon-button"
            onClick={onBackHome}
            type="button"
          >
            <Icon name="arrow-left" size={16} />
            <span className="icon-button__text">{messages.stats.backHome}</span>
          </button>
        </div>
      </header>

      <main className="stats-main">
        <section className="stats-toolbar">
          <div className="stats-toolbar__title">
            <h1>{messages.stats.title}</h1>
            <p>{messages.stats.subtitle}</p>
          </div>

          <div className="stats-toolbar__controls">
            <div className="stats-range" role="group" aria-label={messages.stats.title}>
              {RANGE_OPTIONS.map((option) => (
                <button
                  aria-pressed={range === option}
                  className={range === option ? 'stats-range__btn is-active' : 'stats-range__btn'}
                  key={option}
                  onClick={() => setRange(option)}
                  type="button"
                >
                  {messages.stats.ranges[option]}
                </button>
              ))}
            </div>

            {summary && (
              <div className="stats-toolbar__buttons">
                <button
                  className="stats-action-btn"
                  disabled={refreshing}
                  onClick={() => void loadAnalytics(range, passcode, { bypassCache: true })}
                  type="button"
                >
                  <Icon name="refresh" size={14} />
                  <span>{refreshing ? messages.stats.refreshing : messages.stats.refresh}</span>
                </button>
                <button
                  className="stats-action-btn"
                  onClick={() => void handleCopyRecap()}
                  type="button"
                >
                  <Icon name={copiedRecap ? 'check' : 'copy'} size={14} />
                  <span>{copiedRecap ? messages.stats.copiedRecap : messages.stats.copyRecap}</span>
                </button>
                <button
                  className="stats-action-btn stats-action-btn--accent"
                  onClick={handleExportCsv}
                  type="button"
                >
                  <Icon name="download" size={14} />
                  <span>{messages.stats.exportCsv}</span>
                </button>
              </div>
            )}
          </div>
        </section>

        {authRequired ? (
          <section className="stats-gate">
            <ViewfinderCorners />
            <span className="stats-gate__tag">{messages.stats.pageTag}</span>
            <h2>{messages.stats.passcodeTitle}</h2>
            <p>{messages.stats.passcodeDesc}</p>
            <form className="stats-gate__form" onSubmit={handlePasscodeSubmit}>
              <input
                autoComplete="off"
                onChange={(event) => setPasscodeInput(event.target.value)}
                placeholder={messages.stats.passcodePlaceholder}
                type="password"
                value={passcodeInput}
              />
              <button className="claim-stub__submit" type="submit">
                {messages.stats.passcodeSubmit}
              </button>
            </form>
            {error && <p className="stats-gate__error" role="alert">{error}</p>}
          </section>
        ) : loading && !summary ? (
          <section className="stats-loading">
            <div className="film-loader" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </div>
            <p>{messages.stats.openingStats}</p>
          </section>
        ) : error && !summary ? (
          <section className="stats-gate">
            <h2>{messages.stats.loadError}</h2>
            <p>{error}</p>
            <button
              className="claim-stub__submit"
              onClick={() => void loadAnalytics(range, passcode, { bypassCache: true })}
              type="button"
            >
              {messages.stats.retry}
            </button>
          </section>
        ) : summary && metrics ? (
          <>
            <section className="stats-kpis" aria-label="KPI">
              <article className="stats-kpi stats-kpi--primary">
                <div className="stats-kpi__head">
                  <span>{messages.stats.kpiRolls}</span>
                  <Icon name="camera" size={15} />
                </div>
                <strong className="stats-kpi__num">
                  {summary.overview.publishedAlbums.toLocaleString()}
                </strong>
                <p className="stats-kpi__meta">
                  {messages.stats.kpiRollsMeta(
                    summary.overview.boothDownloads,
                    summary.overview.activeAlbums,
                  )}
                </p>
              </article>

              <article className="stats-kpi">
                <div className="stats-kpi__head">
                  <span>{messages.stats.kpiOpens}</span>
                  <Icon name="qr" size={15} />
                </div>
                <strong className="stats-kpi__num">
                  {summary.overview.albumOpens.toLocaleString()}
                </strong>
                <p className="stats-kpi__meta">
                  {messages.stats.kpiOpensMeta(metrics.opensPerAlbum)}
                </p>
              </article>

              <article className="stats-kpi">
                <div className="stats-kpi__head">
                  <span>{messages.stats.kpiDownloads}</span>
                  <Icon name="download" size={15} />
                </div>
                <div className="stats-kpi__value-row">
                  <strong className="stats-kpi__num">
                    {metrics.totalGalleryDownloads.toLocaleString()}
                  </strong>
                  <span className="stats-rate-pill">
                    {metrics.downloadRatePct !== null
                      ? messages.stats.rateOfOpens(metrics.downloadRatePct)
                      : messages.stats.noOpensYet}
                  </span>
                </div>
                <p className="stats-kpi__meta">
                  {messages.stats.kpiDownloadsMeta(
                    summary.overview.photoDownloads,
                    summary.overview.saveAllCount,
                    summary.overview.decorExports,
                  )}
                </p>
              </article>

              <article className="stats-kpi">
                <div className="stats-kpi__head">
                  <span>{messages.stats.kpiStories}</span>
                  <Icon name="video" size={15} />
                </div>
                <div className="stats-kpi__value-row">
                  <strong className="stats-kpi__num">
                    {summary.overview.storyExports.toLocaleString()}
                  </strong>
                  <span className="stats-rate-pill stats-rate-pill--subtle">
                    {metrics.storyRatePct !== null
                      ? messages.stats.rateOfOpens(metrics.storyRatePct)
                      : messages.stats.noOpensYet}
                  </span>
                </div>
                <p className="stats-kpi__meta">
                  {messages.stats.kpiStoriesMeta(
                    summary.overview.diyExports,
                    formatStorageBytes(summary.overview.activeStorageBytes),
                  )}
                </p>
              </article>
            </section>

            <div className="stats-grid">
              <section className="stats-card stats-frames">
                <div className="stats-card__head">
                  <div>
                    <h2>{messages.stats.topFramesTitle}</h2>
                    <p className="stats-card__hint">{messages.stats.topFramesHint}</p>
                  </div>
                  <span className="stats-mono">
                    {padFrame(summary.topFrames.length)}
                  </span>
                </div>

                {summary.topFrames.length === 0 ? (
                  <p className="stats-empty">{messages.stats.topFramesEmpty}</p>
                ) : (
                  <ol className="stats-frame-list">
                    {summary.topFrames.map((frame, index) => {
                      const sharePct = totalFrameUses > 0
                        ? Math.round((frame.count / totalFrameUses) * 100)
                        : 0
                      const topCount = summary.topFrames[0]?.count || 1
                      const barPct = Math.max(8, Math.round((frame.count / topCount) * 100))
                      const catLabel = resolveFrameCategory(frame.category)

                      return (
                        <li className="stats-frame-item" key={frame.frameId}>
                          <span
                            className={index === 0 ? 'stats-rank stats-rank--gold' : 'stats-rank'}
                          >
                            {padFrame(index + 1)}
                          </span>
                          <div className="stats-frame-item__body">
                            <div className="stats-frame-item__top">
                              <span className="stats-frame-item__name">
                                {frame.frameName}
                                {catLabel && <em className="stats-frame-item__cat">{catLabel}</em>}
                              </span>
                              <span className="stats-frame-item__count">
                                <strong>{messages.stats.usesUnit(frame.count)}</strong>
                                <span>{sharePct}%</span>
                              </span>
                            </div>
                            <div className="stats-bars__track" aria-hidden="true">
                              <span style={{ width: `${barPct}%` }} />
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                )}
              </section>

              <section className="stats-card stats-timeline">
                <div className="stats-card__head">
                  <h2>{messages.stats.timelineTitle}</h2>
                  <div className="stats-legend">
                    <span><i className="is-albums" />{messages.stats.timelineLegendAlbums}</span>
                    <span><i className="is-downloads" />{messages.stats.timelineLegendDownloads}</span>
                    <span><i className="is-stories" />{messages.stats.timelineLegendStories}</span>
                  </div>
                </div>

                {!hasTimelineActivity ? (
                  <p className="stats-empty">{messages.stats.timelineEmpty}</p>
                ) : (
                  <div className="stats-chart-wrap">
                    <div className="stats-chart">
                      {summary.timeline.map((point, index) => {
                        const total = point.albums + point.downloads + point.stories
                        const albumsH = Math.round((point.albums / timelineMax) * 100)
                        const downloadsH = Math.round((point.downloads / timelineMax) * 100)
                        const storiesH = Math.round((point.stories / timelineMax) * 100)
                        const showTick =
                          summary.timeline.length <= 10
                          || index === 0
                          || index === summary.timeline.length - 1
                          || index % Math.ceil(summary.timeline.length / 6) === 0
                        const label = formatTimelineAxisLabel(point.bucket, summary.range)
                        const tooltip = `${label} · ${messages.stats.timelineLegendAlbums}: ${point.albums} · ${messages.stats.kpiOpens}: ${point.opens} · ${messages.stats.timelineLegendDownloads}: ${point.downloads} · ${messages.stats.timelineLegendStories}: ${point.stories}`

                        return (
                          <div
                            className="stats-chart__col"
                            key={point.bucket}
                            title={tooltip}
                          >
                            <div className="stats-chart__bars">
                              {total > 0 ? (
                                <div className="stats-chart__stack">
                                  {point.stories > 0 && (
                                    <span
                                      className="stats-chart__seg is-stories"
                                      style={{ height: `${Math.max(4, storiesH)}%` }}
                                    />
                                  )}
                                  {point.downloads > 0 && (
                                    <span
                                      className="stats-chart__seg is-downloads"
                                      style={{ height: `${Math.max(4, downloadsH)}%` }}
                                    />
                                  )}
                                  {point.albums > 0 && (
                                    <span
                                      className="stats-chart__seg is-albums"
                                      style={{ height: `${Math.max(6, albumsH)}%` }}
                                    />
                                  )}
                                </div>
                              ) : (
                                <span className="stats-chart__zero" />
                              )}
                            </div>
                            <span className="stats-chart__tick">
                              {showTick ? label : ''}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </section>
            </div>

            <div className="stats-breakdowns">
              <BreakdownCard
                emptyLabel={messages.stats.breakdownEmpty}
                items={summary.layouts}
                resolveLabel={resolveLayoutLabel}
                title={messages.stats.layoutsTitle}
              />
              <BreakdownCard
                emptyLabel={messages.stats.breakdownEmpty}
                items={summary.filters}
                resolveLabel={resolveFilterLabel}
                title={messages.stats.filtersTitle}
              />
              <BreakdownCard
                emptyLabel={messages.stats.breakdownEmpty}
                items={summary.locales}
                resolveLabel={resolveLocaleLabel}
                title={messages.stats.localesTitle}
              />
            </div>

            <footer className="stats-footer">
              <span>ITMOment · {messages.stats.pageTag}</span>
              <span className="stats-mono">
                {messages.stats.updatedAt(formatUpdatedTime(summary.generatedAt, locale))}
              </span>
            </footer>
          </>
        ) : null}
      </main>
    </div>
  )
}
