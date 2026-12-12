import { describe, expect, it } from 'vitest'
import { resolveMime, sniffMime } from '@fairhaven/board-core'
import { mediaKindForLabel } from '../src/lib/media'

const enc = (s: string) => new TextEncoder().encode(s)
const bytes = (...n: number[]) => new Uint8Array(n)

describe('mime sniff fallback (board-core)', () => {
  it('ID3-headed bytes with mime 0 -> audio/mpeg (player kind)', () => {
    const mime = resolveMime(0, enc('ID3xxxx'))
    expect(mime).toBe('audio/mpeg')
    expect(mediaKindForLabel(mime!)).toBe('audio')
  })
  it('raw frame-sync bytes with mime 0 -> audio/mpeg', () => {
    expect(resolveMime(0, bytes(0xff, 0xfb, 0x90, 0x00))).toBe('audio/mpeg')
  })
  it('known record mime + contradictory magic -> record mime wins', () => {
    expect(resolveMime(7, enc('ID3xxxx'))).toBe('image/png') // 7 = image/png
  })
  it('random/unknown bytes with mime 0 -> stays file', () => {
    const mime = resolveMime(0, bytes(0x01, 0x23, 0x45, 0x67))
    expect(mime).toBeUndefined()
    expect(mediaKindForLabel(mime ?? 'application/octet-stream')).toBe('file')
  })
  it('truncated inputs (0-2 bytes) -> no crash, no classification', () => {
    expect(sniffMime(new Uint8Array(0))).toBeUndefined()
    expect(sniffMime(bytes(0x49))).toBeUndefined()
    expect(resolveMime(0, enc('ID'))).toBeUndefined()
  })
})
