import { describe, it, expect } from 'vitest'
import { chunkText } from './scanner.js'

describe('chunkText', () => {
  it('returns single chunk for short text', () => {
    const chunks = chunkText('hello world')
    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toBe('hello world')
  })

  it('returns single chunk for text exactly at limit', () => {
    const text = 'a'.repeat(1500)
    expect(chunkText(text)).toHaveLength(1)
  })

  it('splits long text into overlapping chunks', () => {
    const text = 'a'.repeat(3000)
    const chunks = chunkText(text)
    // 3000 chars: chunk 0 = 0..1499, chunk 1 = 1350..2849, chunk 2 = 2700..2999
    expect(chunks.length).toBeGreaterThan(1)
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(1500)
    }
  })

  it('overlapping chunks share content at boundaries', () => {
    const text = 'a'.repeat(1500) + 'b'.repeat(1500)
    const chunks = chunkText(text)
    // Second chunk should start 150 chars before the boundary
    expect(chunks[0].endsWith('a')).toBe(true)
    expect(chunks[1].startsWith('a')).toBe(true)
  })

  it('empty string returns one empty chunk', () => {
    expect(chunkText('')).toEqual([''])
  })
})
