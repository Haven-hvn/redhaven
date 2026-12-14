'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAccount, useWalletClient } from 'wagmi'
import { MIME_TO_ENUM, SUBJECT_MAX_BYTES, TEXT_MAX_BYTES } from '@fairhaven/board-core'
import { useMyMembership, useResolvedSubreddit, useSubreddits } from '@/hooks/useSubreddit'
import { Page } from '@/components/Page'
import { AboutSubreddit } from '@/components/Sidebar'
import { RateLimitNotice } from '@/components/RateLimitNotice'
import { MEDIA_LIMIT_BYTES, formatBytes, submitThread, writeProgressLabel, type BrowserWallet } from '@/lib/post'
import { commentsPath, submitPath } from '@/lib/paths'
import { openWalletModal } from '@/lib/wallet'
import { useSession } from '@/store/session'

export default function SubmitPage() {
  return (
    <Suspense fallback={<Page><p className="empty">loading…</p></Page>}>
      <Submit />
    </Suspense>
  )
}

function utf8Len(s: string): number {
  return new TextEncoder().encode(s).length
}

interface SubmitDraft {
  subject: string
  text: string
  sealText?: boolean
  sealMedia?: boolean
}

/** Unposted submission drafts survive reloads (per subreddit; the attached
 * file can't persist). Cleared on successful post. */
function loadSubmitDraft(key: string): Partial<SubmitDraft> {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return {}
    const p = JSON.parse(raw) as Partial<SubmitDraft>
    const out: Partial<SubmitDraft> = {}
    if (typeof p.subject === 'string') out.subject = p.subject.slice(0, 500)
    if (typeof p.text === 'string') out.text = p.text.slice(0, 20000)
    if (typeof p.sealText === 'boolean') out.sealText = p.sealText
    if (typeof p.sealMedia === 'boolean') out.sealMedia = p.sealMedia
    return out
  } catch {
    return {}
  }
}

function Submit() {
  const params = useSearchParams()
  const router = useRouter()
  const s = params.get('s')
  const sub = useResolvedSubreddit(s)
  const subs = useSubreddits()
  const { isConnected } = useAccount()
  const { data: wallet } = useWalletClient()
  const me = useMyMembership(sub.data?.ref.gate)
  const subjRef = useRef<HTMLInputElement>(null)
  const draftKey = `rh-submit-draft:${s ?? 'none'}`
  const [draft] = useState<Partial<SubmitDraft>>(() => loadSubmitDraft(draftKey))
  const [subject, setSubject] = useState(draft.subject ?? '')
  const [text, setText] = useState(draft.text ?? '')
  const [file, setFile] = useState<File | undefined>(undefined)
  const [sealText, setSealText] = useState<boolean | undefined>(draft.sealText)
  const [sealMedia, setSealMedia] = useState<boolean | undefined>(draft.sealMedia)

  useEffect(() => {
    const write = () => {
      try {
        if (!subject && !text) localStorage.removeItem(draftKey)
        else localStorage.setItem(draftKey, JSON.stringify({ subject, text, sealText, sealMedia }))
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
  }, [draftKey, subject, text, sealText, sealMedia])
  const [stage, setStage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const addPending = useSession((x) => x.addPending)
  const resolvePending = useSession((x) => x.resolvePending)
  const failPending = useSession((x) => x.failPending)
  const setPendingStage = useSession((x) => x.setPendingStage)

  if (!s) {
    return (
      <Page>
        <div className="submit-page">
          <h1>submit to a subreddit</h1>
          <p className="muted">Pick where to post. Only subreddits whose token you hold will accept it.</p>
          {subs.isError && <RateLimitNotice error={subs.error} />}
          <ul className="sr-list">
            {(subs.data ?? []).map((d) => (
              <li key={d.key}><a href={submitPath(d.board)}>r/{d.board}</a> <span className="muted">· {d.title}</span></li>
            ))}
          </ul>
          <p className="muted small">Not listed? Any token can be a topic. <a href="/subreddits/create/">Name one first</a>, then post there.</p>
        </div>
      </Page>
    )
  }
  if (sub.isError) return <Page><RateLimitNotice error={sub.error} /></Page>
  if (sub.isLoading) return <Page current={s}><p className="empty">loading…</p></Page>
  if (!sub.data) return <Page current={s}><p className="empty">Unknown subreddit <b>{s}</b>.</p></Page>
  const sr = sub.data
  const doSealText = sealText ?? sr.defaults.sealText
  const doSealMedia = sealMedia ?? sr.defaults.sealMedia
  const subjectBytes = utf8Len(subject)
  const textBytes = utf8Len(text)
  const mimeKnown = !file || (MIME_TO_ENUM[file.type] ?? MIME_TO_ENUM[file.type.split(';')[0]?.trim() ?? '']) !== undefined
  const fileOk = !file || file.size <= MEDIA_LIMIT_BYTES
  const valid = subject.trim() !== '' && subjectBytes <= SUBJECT_MAX_BYTES && textBytes <= TEXT_MAX_BYTES && fileOk && (text.trim() !== '' || !!file)

  const submit = async () => {
    if (!wallet || !valid || stage) return
    setError(null)
    const tempId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    addPending({ tempId, kind: 'submission', subreddit: sr.ref.slug, subject, text, sealedText: doSealText, createdAtMs: Date.now() })
    try {
      const res = await submitThread({ wallet: wallet as unknown as BrowserWallet, subreddit: sr, subject: subject.trim(), text, sealText: doSealText, ...(file ? { file } : {}), sealMedia: doSealMedia, onProgress: (p) => { setStage(writeProgressLabel(p)); setPendingStage(tempId, p.stage) } })
      resolvePending(tempId, res.key)
      try {
        localStorage.removeItem(draftKey)
      } catch {
        // ignore unavailable storage
      }
      router.push(commentsPath(sr.ref.slug, res.key))
    } catch (e) {
      const raw = e instanceof Error ? e.message.toLowerCase() : ''
      const msg =
        raw.includes('user rejected') || raw.includes('user denied') || raw.includes('rejected the request')
          ? 'Cancelled — nothing was signed.'
          : raw.includes('over the') && e instanceof Error
            ? e.message.split('\n')[0]
            : 'Posting failed — try again'
      setError(msg)
      failPending(tempId, msg)
      setStage(null)
      subjRef.current?.focus()
    }
  }

  const exposure = [
    `title: public — shown in every app on this desktop`,
    text.trim() ? (doSealText ? 'text: locked, members only' : 'text: public — anyone can read it') : null,
    file ? (doSealMedia ? `media: locked, members only (${formatBytes(file.size)})` : `media: public (${formatBytes(file.size)})`) : null,
  ].filter(Boolean).join(' · ')

  return (
    <Page current={sr.ref.slug} side={<AboutSubreddit sub={sr} />}>
      <div className="submit-page">
        <h1>submit to r/{sr.ref.slug}</h1>
        {!isConnected ? (
          <p><a href="#" onClick={(e) => { e.preventDefault(); void openWalletModal() }}>connect a wallet</a> that holds this topic's token to post.</p>
        ) : me.data && !me.data.member ? (
          <p className="error">only members can post here · you hold {me.data.balance.toString()} of the {sr.ref.gate.threshold.toString()} needed.</p>
        ) : null}
        <form
          className="submit-form"
          onSubmit={(e) => { e.preventDefault(); void submit() }}
          onKeyDown={(e) => {
            // ⌘/Ctrl+Enter posts from anywhere in the form.
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.requestSubmit()
            }
          }}
          onPaste={(e) => {
            // Paste-to-attach (screenshots land on the clipboard as files):
            // hijack only when there's no plain text to paste into the field.
            const file = e.clipboardData.files?.[0]
            if (!file || stage) return
            const target = e.target as HTMLElement
            const typingText = target instanceof HTMLTextAreaElement || target.isContentEditable
            if (typingText && e.clipboardData.getData('text/plain')) return
            e.preventDefault()
            setFile(file)
          }}
        >
          <label>
            <span className="label">title</span>
            <input ref={subjRef} value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} disabled={!!stage} required />
            <span className={`hint${subjectBytes > SUBJECT_MAX_BYTES ? ' over' : ''}`}>{subjectBytes}/{SUBJECT_MAX_BYTES} bytes · always public</span>
          </label>
          <label>
            <span className="label">text <span className="muted">(optional)</span></span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} disabled={!!stage} />
            <span className={`hint${textBytes > TEXT_MAX_BYTES ? ' over' : ''}`}>{textBytes}/{TEXT_MAX_BYTES} bytes</span>
            <span className="seal-toggle"><input type="checkbox" checked={doSealText} onChange={(e) => setSealText(e.target.checked)} disabled={!!stage} /> lock text (members only)</span>
          </label>
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (!stage) setFile(e.dataTransfer.files?.[0])
            }}
          >
            <span className="label">media <span className="muted">(optional, up to {formatBytes(MEDIA_LIMIT_BYTES)} — stored online, paid from your wallet; or drop a file here)</span></span>
            <input type="file" aria-label="Attach media (or drop a file here)" onChange={(e) => setFile(e.target.files?.[0])} disabled={!!stage} accept="image/*,video/*,audio/*,application/pdf,text/plain,text/markdown,.cbz,.cbr" />
            {file && !fileOk && <span className="hint over">file is over the limit</span>}
            {file && !mimeKnown && <span className="hint">unknown type — saved as a file you download, not play</span>}
            <span className="seal-toggle"><input type="checkbox" checked={doSealMedia} onChange={(e) => setSealMedia(e.target.checked)} disabled={!!stage || !file} /> lock media (members only)</span>
          </label>
          <p className="exposure">{exposure}</p>
          <p>
            <button type="submit" disabled={!valid || !wallet || !!stage || (me.data ? !me.data.member : false)}>{stage ?? 'submit'}</button>
          </p>
          {error && <p className="error" role="alert">{error}</p>}
          <p className="muted small">Your post stays up {Math.round(sr.threadTtlS / 86400)} days. Locked parts open only for members; titles are public.</p>
        </form>
      </div>
    </Page>
  )
}
