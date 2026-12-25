import AbstractSource from './abstract.js'
import { _fetch, getTsukiId } from './utils.js'

const QUALITIES = ['2160', '1440', '1080', '720', '576', '540', '480']

export default new class TsukiHime extends AbstractSource {
  url = atob('aHR0cHM6Ly9hcGkudHN1a2loaW1lLm9yZy92MQ==')

  /**
   * @param {import('../').TorrentResult[]} results
   * @param {{ resolution?: string, exclusions?: string[] }} opts
   * @returns {import('../').TorrentResult[]}
   */
  #filter(results, { resolution, exclusions } = {}) {
    return results.filter(({ title }) => {
      const _title = title.toLowerCase()
      if (exclusions?.some(exclusion => _title.includes(exclusion.toLowerCase()))) return false
      return !(resolution && QUALITIES.filter(quality => quality !== resolution).some(quality => {
        const pattern = new RegExp(`(?:^|\\D)${quality}[pi]|\\d\\s*[x\\u00d7]\\s*${quality}(?!\\d)|[\\[(]\\s*${quality}\\s*[\\])]`)
        return pattern.test(_title) || (quality === '2160' && !_title.includes(`${resolution}p`) && /(?:^|[^a-z0-9])(?:4k|uhd)(?=$|[^a-z0-9])/.test(_title))
      }))
    })
  }

  /**
   * @param {import('./types.d.ts').TsukiTorrent[]} results
   * @param {{ batch?: boolean }} opts
   * @returns {import('../').TorrentResult[]}
   */
  #map(results, { batch = false } = {}) {
    return results.map(({
      name,
      btih,
      totalsize,
      audiolangs,
      sublangs,
      filecount,
      source_date
    }) => ({
      title: (() => {
        let _title = name
        if (audiolangs?.length > 1 && !/DUAL/i.test(_title)) _title += ' Dual Audio'
        //if (!sublangs?.length && !/RAW/i.test(_title.slice(10))) _title += ' RAW' // this data is highly unreliable...
        return _title
      })(),
      link: `magnet:?xt=urn:btih:${btih}&dn=${encodeURIComponent(name)}`,
      hash: btih,
      seeders: 0, // Currently not available, requires scraping.
      leechers: 0, // Currently not available, requires scraping.
      downloads: 0, // Currently not available, requires scraping.
      size: totalsize,
      sub_lang: sublangs ?? [],
      audio_lang: audiolangs ?? [],
      dual_audio: (audiolangs ?? []).length > 1,
      accuracy: 'medium',
      type: batch || ((filecount > 1 || filecount === 0) && /\bBATCH\b/i.test(name)) ? 'batch' : undefined,
      date: new Date(source_date * 1_000)
    }))
  }

  /**
   * @param {string} tsukiId
   * @param {{ episode?: number, resolution?: string, exclusions?: string[], batch?: boolean, movie?: boolean }} opts
   * @returns {Promise<import('../').TorrentResult[]>}
   */
  async #query(tsukiId, { episode, resolution, exclusions, batch = false, movie = false } = {}) {
    const path = episode != null ? `animes/${tsukiId}/episodes/${episode}?limit=100`
      : batch ? `torrents?anime_id=${tsukiId}&sort_by=totalsize&order=desc&limit=100` : `animes/${tsukiId}?limit=100`
    const res = await _fetch(`${this.url}/${path}`)
    if (!res.ok) throw new Error(`Failed to query source for results: HTTP ${res.status} ${res.statusText}`)

    /** @type {import('./types.d.ts').TsukiResponse} */
    const data = await res.json()
    if (data?.error || !data?.results?.length) return []

    /** @type {import('../').TorrentResult[]} */
    const mappedData = this.#map(batch ? data.results.filter(({ filecount, name }) => filecount > 1 || (filecount === 0 && /\bBATCH\b/i.test(name))) : movie ? data.results.filter(({ filecount }) => filecount <= 1) : data.results, { batch })
    return this.#filter(mappedData, { resolution, exclusions })
  }

  /** @type {import('../').SearchFunction} */
  async single({ anidbAid, anilistId, media, episode, resolution, exclusions }) {
    if (!anidbAid && !anilistId && !media?.idMal) throw new Error('No anidbAid, anilistId or idMal provided')
    if (episode == null) return []
    const tsukiId = await getTsukiId(this.url, anilistId, anidbAid, media?.idMal)
    if (!tsukiId) return []
    return this.#query(tsukiId, { episode, resolution, exclusions })
  }

  /** @type {import('../').SearchFunction} */
  async batch({ anidbAid, anilistId, media, resolution, exclusions }) {
    if (!anidbAid && !anilistId && !media?.idMal) throw new Error('No anidbAid, anilistId or idMal provided')
    const tsukiId = await getTsukiId(this.url, anilistId, anidbAid, media?.idMal)
    if (!tsukiId) return []
    return this.#query(tsukiId, { resolution, exclusions, batch: true })
  }

  /** @type {import('../').SearchFunction} */
  async movie({ anidbAid, anilistId, media, episodeCount, resolution, exclusions }) {
    if (episodeCount > 1) return []
    if (!anidbAid && !anilistId && !media?.idMal) throw new Error('No anidbAid, anilistId or idMal provided')
    const tsukiId = await getTsukiId(this.url, anilistId, anidbAid, media?.idMal)
    if (!tsukiId) return []
    return this.#query(tsukiId, { resolution, exclusions, movie: true })
  }

  /** @returns {Promise<boolean>} */
  async validate() {
    return (await _fetch(`${this.url}/stats`))?.ok
  }
}()