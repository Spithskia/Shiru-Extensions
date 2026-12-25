import AbstractSource from './abstract.js'

const URLS = [
  atob('aHR0cHM6Ly9zZWFkZXgubW9lL2FwaS9jb2xsZWN0aW9ucy9lbnRyaWVzL3JlY29yZHM='),
  atob('aHR0cHM6Ly9yZWxlYXNlcy5tb2UvYXBpL2NvbGxlY3Rpb25zL2VudHJpZXMvcmVjb3Jkcw==')
]
const QUALITIES = ['2160', '1440', '1080', '720', '576', '540', '480']
// Info to copy from a file name into the batch title, since SeaDex does not provide one.
const TITLE_TAGS = new RegExp(`(?<![a-z0-9])(?:${[
  /\d{3,4}[x\u00d7]\d{3,4}[pi]?|\d{3,4}[pi]|4K|UHD|HDR(?:10)?\+?|SDR|HLG|DV|DoVi|Dolby[ .]?Vision/,
  /(?:JP|US)?BD(?:-?(?:Rip|Remux))?|Blu-?Ray|BRRip|(?:R[12]J?[ .]?)?DVD(?:-?(?:Rip|Remux))?|(?:Hybrid[ .-])?Remux|Hybrid(?=[ .-]Blu-?Ray)/,
  new RegExp(`(?:(?:${atob('Q1J8TkZ8QU1aTnxEU05QfEhNQVh8TUFYfEFETnxISURJVkV8SElESXxIVUxVfEZVTkl8VlJWfEJJTEl8Qi1HbG9iYWx8QUJFTUF8VS0/TkVYVHxCQUhBfEFUVlB8aVQ=')})[ .])?WEB(?:[ .-]?(?:DL|Rip|Encode))?`),
  /HDTV(?:Rip)?|TVRip|(?<=[[(])(?:LD|VHS)(?=[\])])/,
  /x26[456]|H[ .]?26[456]|HEVC(?:10)?|VVC|AVC|AV1|VP9|VC-?1|MPEG-?[24]|XviD|DivX/,
  /(?:8|10|12)[ -]?bits?|(?:Hi|MA|Main)10p?|Hi4(?:22|44)P{0,2}|YUV4\d\dP(?:10)?/,
  /(?:\dx)?(?:FLAC|Q?AAC|Opus|Vorbis|MP[23]|L?PCM|E-?AC-?3|AC-?3|DDPA?|DD\+|DD(?=[ .]?\d\.\d)|DTS(?:[ .-]?(?:HD(?:[ .-]?(?:MA|HRA))?|MA|ES|X))?|(?:True[ .-]?|T)HD|MLP(?: FBA)?|Atmos)(?:x\d)?(?:[ .]?\d\.\d)?/,
  /Multi(?:ple)?[ .-]?(?:Audio[ .-])?Sub(?:title)?s?|MSubs?|Uncensored/
].map(({ source }) => source).join('|')})(?![a-z0-9])`, 'gi')
const EPISODE = /(?:S\d+E|\bEp?\.? ?|\s-\s)(\d{1,4})(?:[-~&+]E?(\d{1,4}))?(?=v\d|[^\da-z]|$)/gi
const ABSOLUTE_EPISODE = /(?:\s-\s|\((?!(?:19|20)\d\d\)))(\d{3,4})(?:[-~&+](\d{3,4}))?(?=v\d|[^\da-z]|$)/gi

export default new class SeaDex extends AbstractSource {
  url = URLS[0]

  /**
   * @param {{ length: number, name: string }[]} files
   * @returns {string}
   */
  #mainFileName(files = []) {
    const { name } = files.reduce((largest, file) => file.length > largest.length ? file : largest, { length: 0, name: '' })
    return name.replace(/\[[\da-f]{8}]/gi, '')
  }

  /**
   * @param {{ files: { length: number, name: string }[], dualAudio: boolean }} torrent
   * @param {{ resolution?: string, exclusions?: string[] }} opts
   * @returns {boolean}
   */
  #matchesFilters({ files, dualAudio }, { resolution, exclusions }) {
    const name = this.#mainFileName(files).toLowerCase()
    if (exclusions?.some(exclusion => exclusion === 'DUAL' ? dualAudio : name.includes(exclusion.toLowerCase()))) return false
    return !(resolution && QUALITIES.filter(quality => quality !== resolution).some(quality => {
      const pattern = new RegExp(`(?:^|\\D)${quality}[pi]|\\d\\s*[x\\u00d7]\\s*${quality}(?!\\d)|[\\[(]\\s*${quality}\\s*[\\])]`)
      return pattern.test(name) || (quality === '2160' && !name.includes(`${resolution}p`) && /(?:^|[^a-z0-9])(?:4k|uhd)(?=$|[^a-z0-9])/.test(name))
    }))
  }

  /**
   * @param {{ length: number, name: string }[]} files
   * @param {{ episode?: number, absoluteEpisode?: number, seasonEpisode?: number, episodeCount?: number }} opts
   * @returns {boolean}
   */
  #matchesEpisode(files = [], { episode, absoluteEpisode, seasonEpisode, episodeCount }) {
    const videos = files.map(({ name }) => name.split('/').pop()).filter(name => /\.(?:mkv|mp4|avi)$/i.test(name))
    if (episode == null || videos.length >= episodeCount * 0.8) return true
    const findNumbers = pattern => [...new Set(videos.flatMap(name => [...name.matchAll(pattern)]).flatMap(([, ...numbers]) => numbers.filter(Boolean).map(Number)))]
    const absolute = findNumbers(ABSOLUTE_EPISODE)
    const numbers = absolute.length > 1 ? absolute : findNumbers(EPISODE)
    const wanted = absolute.length > 1 ? [episode, absoluteEpisode] : [episode, absoluteEpisode, seasonEpisode]
    return numbers.length < 2 || wanted.some(number => number >= Math.min(...numbers) && number <= Math.max(...numbers))
  }

  /**
   * @param {{ files: { length: number, name: string }[], releaseGroup: string, dualAudio: boolean }} torrent
   * @param {string} title
   * @returns {string}
   */
  #batchTitle({ files, releaseGroup, dualAudio }, title) {
    const tags = [...new Set(this.#mainFileName(files).replace(`[${releaseGroup}]`, '').match(TITLE_TAGS))].join(' ')
    return `[${releaseGroup}] ${title}${tags ? ` (${tags})` : ''}${dualAudio ? ' Dual Audio' : ''}`
  }

  /** @type {import('../').SearchFunction} */
  async single({ anilistId, media, mappingsE, titles, episode, absoluteEpisode, episodeCount, resolution, exclusions }) {
    if (!anilistId) throw new Error('No anilistId provided')
    if (!titles?.length) throw new Error('No titles provided')

    const query = new URLSearchParams({
      page: '1',
      perPage: '1',
      filter: `alID="${anilistId}"`,
      skipTotal: '1',
      expand: 'trs'
    })
    const res = await fetch(`${this.url}?${query}`)
    if (!res?.ok) throw new Error(`Failed to query source for results: HTTP ${res?.status} ${res?.statusText}`)

    /** @type {import('./types.d.ts').SeaDex} */
    const { items } = await res.json()

    const trs = items?.[0]?.expand?.trs
    if (!trs?.length || !Array.isArray(trs)) return []

    return trs.filter(({ infoHash, files }) => !(infoHash === '<redacted>' || (episodeCount > 1 && files?.length === 1)))
        .filter(({ files }) => this.#matchesEpisode(files, { episode, absoluteEpisode, seasonEpisode: mappingsE?.episodeNumber, episodeCount }))
        .filter(torrent => this.#matchesFilters(torrent, { resolution, exclusions }))
        .map(({ infoHash, files, releaseGroup, dualAudio, isBest, created }) => ({
          hash: infoHash,
          link: infoHash,
          title: files.length === 1 ? files[0].name : this.#batchTitle({ files, releaseGroup, dualAudio }, titles[0]),
          size: files.reduce((total, { length }) => total + length, 0),
          type: isBest ? 'best' : 'alt',
          audio_lang: media?.countryOfOrigin === 'JP' ? ['ja', ...(dualAudio ? ['en'] : [])] : [],
          dual_audio: dualAudio,
          date: new Date(created),
          seeders: 0,
          leechers: 0,
          downloads: 0,
          accuracy: 'high'
        }))
  }

  /** @type {import('../').SearchFunction} */
  async batch(opts) {
    return [] // single already gets batches from the anilistId
  }

  /** @type {import('../').SearchFunction} */
  async movie(opts) {
    return [] // single already gets movies from the anilistId
  }

  /** @returns {Promise<boolean>} */
  async validate() {
    for (const url of URLS) {
      try {
        if (!(await fetch(`${url}?perPage=1`))?.ok) continue

        this.url = url
        return true
      } catch {}
    }
    return false
  }
}()