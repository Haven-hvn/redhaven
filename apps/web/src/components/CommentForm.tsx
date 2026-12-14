'use client'

import { useEffect, useRef, useState } from 'react'
import { useAccount, useWalletClient } from 'wagmi'
import { TEXT_MAX_BYTES, type ResolvedBoard, type ThreadRecord } from '@fairhaven/board-core'
import { useMyMembership } from '@/hooks/useSubreddit'
import { submitComment, writeProgressLabel, type BrowserWallet } from '@/lib/post'
import { useSession } from '@/store/session'
import { openWalletModal } from '@/lib/wallet'

function utf8Len(s: string): number {
  return new TextEncoder().encode(s).length
}

/** Unposted comment drafts survive reloads (per subreddit/thread/parent).
 * Cleared on successful post or when the box is emptied. */
function loadCommentDraft(key: string): { text: string; seal?: boolean } {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return { text: '' }
    const p = JSON.parse(raw) as { text?: unknown; seal?: unknown }
    return {
      text: typeof p.text === 'string' ? p.text.slice(0, 20000) : '',
      ...(typeof p.seal === 'boolean' ? { seal: p.seal } : {}),
    }
  } catch {
    return { text: '' }
  }
}

/** reddit's comment box, with the per-field sealing choice and a live exposure line. */
export function CommentForm({ sub, root, parent, currentBlock, onDone, onCancel }: { sub: ResolvedBoard; root: ThreadRecord; parent?: string; currentBlock?: number; onDone: () => void; onCancel?: () => void }) {
  const { isConnected } = useAccount()
  const { data: wallet } = useWalletClient()
  const me = useMyMembership(sub.ref.gate)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const draftKey = `rh-comment-draft:${sub.ref.slug}:${root.key}:${parent ?? 'root'}`
  const [draft] = useState(() => loadCommentDraft(draftKey))
  const [text, setText] = useState(draft.text)
  const [seal, setSeal] = useState(draft.seal ?? sub.defaults.sealText)

  useEffect(() => {
    const write = () => {
      try {
        if (!text) localStorage.removeItem(draftKey)
        else localStorage.setItem(draftKey, JSON.stringify({ text, seal }))
      } catch {
        // ignore quota/unavailable storage
      }
    }
    const t = window.setTimeout(write, 300)
    // Flush on pagehide so closing the tab inside the debounce window
    // doesn't lose the last keystrokes.
    window.addEventListener('pagehide', write)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('pagehide', write)
    }
  }, [draftKey, text, seal])
  const [stage, setStage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { addPending, setPendingStage, resolvePending, failPending, dropPending } = useSession()
  const bytes = utf8Len(text)
  const over = bytes > TEXT_MAX_BYTES

  if (!isConnected) {
    return (
      <div className="usertext">
        <p className="muted">
          <a href="#" onClick={(e) => { e.preventDefault(); void openWalletModal() }}>connect a wallet</a> to comment.
        </p>
      </div>
    )
  }
  if (me.data && !me.data.member) {
    return (
      <div className="usertext">
        <p className="muted">only members can comment here — this topic needs {sub.ref.gate.threshold.toString()} of its token; you hold {me.data.balance.toString()}.</p>
      </div>
    )
  }

  const submit = async () => {
    if (!wallet || !text.trim() || over || stage) return
    setError(null)
    const tempId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    addPending({ tempId, kind: 'comment', subreddit: sub.ref.slug, root: root.key, ...(parent ? { parent } : {}), text, sealedText: seal, createdAtMs: Date.now() })
    try {
      const res = await submitComment({ wallet: wallet as unknown as BrowserWallet, subreddit: sub, root, ...(parent ? { parentKey: parent } : {}), text, sealText: seal, ...(currentBlock !== undefined ? { currentBlock } : {}), onProgress: (p) => { const l = writeProgressLabel(p); setStage(l); setPendingStage(tempId, p.stage) } })
      resolvePending(tempId, res.key)
      setText('')
      setStage(null)
      onDone()
      window.setTimeout(() => dropPending(tempId), 60_000)
    } catch (e) {
      const raw = e instanceof Error ? e.message.toLowerCase() : ''
      const msg =
        raw.includes('user rejected') || raw.includes('user denied') || raw.includes('rejected the request')
          ? 'Cancelled — nothing was signed.'
          : 'Posting failed — try again'
      setError(msg)
      failPending(tempId, msg)
      setStage(null)
      textRef.current?.focus()
    }
  }

  return (
    <form className="usertext" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <textarea
        ref={textRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // ⌘/Ctrl+Enter posts (plain Enter stays a newline in the comment box).
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.form?.requestSubmit()
          }
        }}
        rows={6}
        placeholder={parent ? 'reply' : 'leave a comment'}
        disabled={!!stage}
        aria-label="comment text"
      />
      <div className="usertext-buttons">
        <button type="submit" disabled={!text.trim() || over || !!stage}>{stage ?? 'save'}</button>
        {onCancel && <button type="button" onClick={onCancel} disabled={!!stage}>cancel</button>}
        <label className="seal-toggle">
          <input type="checkbox" checked={seal} onChange={(e) => setSeal(e.target.checked)} disabled={!!stage} /> lock text (members only)
        </label>
        <span className={`exposure${over ? ' over' : ''}`}>
          {seal ? 'text: locked · readable by members only' : 'text: public · readable by anyone'} · {bytes}/{TEXT_MAX_BYTES} bytes
        </span>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}
