'use client'

import { useState } from 'react'

/** `navigator.share` with clipboard fallback (haven-dapp's pattern). */
export function ShareLink({ path, title, label = 'share' }: { path: string; title: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [showUrl, setShowUrl] = useState(false)
  const run = async () => {
    const url = `${window.location.origin}${path}`
    try {
      const nav = navigator as Navigator & { share?: (d: { title?: string; url?: string }) => Promise<void> }
      if (typeof nav.share === 'function') {
        await nav.share({ title, url })
        return
      }
      await navigator.clipboard.writeText(url)
      setState('copied')
    } catch {
      // Native prompt() is blocked in the desktop sandbox — show the URL in
      // a selectable field instead so it can still be copied by hand.
      setShowUrl(true)
      setState('failed')
    }
    window.setTimeout(() => setState('idle'), 1500)
  }
  return (
    <li>
      <a href="#" aria-live="polite" onClick={(e) => { e.preventDefault(); void run() }}>{state === 'copied' ? 'copied' : state === 'failed' ? 'copy failed' : label}</a>
      {showUrl && (
        <input
          type="text"
          readOnly
          autoFocus
          value={`${window.location.origin}${path}`}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Link to copy"
          style={{ marginLeft: 6, width: 260, maxWidth: '70vw', fontSize: 11 }}
        />
      )}
    </li>
  )
}
