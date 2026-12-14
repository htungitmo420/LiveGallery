import { describe, expect, it } from 'vitest'
import { buildBoothAppUrl, DEFAULT_BOOTH_APP_URL } from '../src/lib/suiteLinks'

describe('buildBoothAppUrl', () => {
  it('returns a clean base URL for default locale (vi) and theme (winter)', () => {
    expect(
      buildBoothAppUrl({ locale: 'vi', theme: 'winter', baseUrl: DEFAULT_BOOTH_APP_URL }),
    ).toBe('https://photobooth-itmo.vercel.app/')
  })

  it('carries non-default locale, theme, and transition source seamlessly', () => {
    expect(
      buildBoothAppUrl({ locale: 'en', theme: 'dark', from: 'gallery', baseUrl: DEFAULT_BOOTH_APP_URL }),
    ).toBe('https://photobooth-itmo.vercel.app/?lang=en&theme=dark&from=gallery')

    expect(
      buildBoothAppUrl({ locale: 'ru', theme: 'winter', baseUrl: DEFAULT_BOOTH_APP_URL }),
    ).toBe('https://photobooth-itmo.vercel.app/?lang=ru')

    expect(
      buildBoothAppUrl({ locale: 'vi', theme: 'light', from: 'gallery', baseUrl: DEFAULT_BOOTH_APP_URL }),
    ).toBe('https://photobooth-itmo.vercel.app/?theme=light&from=gallery')
  })

  it('falls back safely when given an invalid base URL', () => {
    expect(
      buildBoothAppUrl({ locale: 'en', theme: 'light', baseUrl: 'not a valid url' }),
    ).toBe(DEFAULT_BOOTH_APP_URL)
  })
})
