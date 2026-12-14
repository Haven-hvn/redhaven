'use client'

import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CHAIN_LABEL, gateSpecOf } from '@fairhaven/board-core'
import { Page } from '@/components/Page'
import { SideBox } from '@/components/Sidebar'
import { useAllVoteStatuses } from '@/hooks/useVotes'
import { useSession } from '@/store/session'
import { useFilters } from '@/store/filters'
import { voteDb, type StoredSession } from '@/lib/votes/db'
import { revokeSession } from '@/lib/votes/sessions'
import { forgetReceipts } from '@/lib/receipt'
import { forgetWrapKey } from '@/lib/votes/keystore'
import { forgetKeys, forgetUnlockedKeys } from '@/lib/aol'
import { clearOpened } from '@/lib/media'
import { shortAddress } from '@/lib/format'
import { env } from '@/lib/env'

export default function PrefsPage() {
  const relay = useSession((s) => s.relay)
  const setRelay = useSession((s) => s.setRelay)
  const assetInfo = useSession((s) => s.assetInfo)
  const setAssetInfo = useSession((s) => s.setAssetInfo)
  const filters = useFilters((s) => s.filters)
  const unmuteAddress = useFilters((s) => s.unmuteAddress)
  const unmuteCommunity = useFilters((s) => s.unmuteCommunity)
  const setHideClear = useFilters((s) => s.setHideClear)
  const setShowStubs = useFilters((s) => s.setShowStubs)
  const statuses = useAllVoteStatuses()
  const qc = useQueryClient()
  const [sessions, setSessions] = useState<StoredSession[]>([])
  const [persistent, setPersistent] = useState<boolean | undefined>(undefined)
  const reload = () => void voteDb.listSessions().then(setSessions)
  useEffect(() => {
    reload()
    void voteDb.isPersistent().then(setPersistent)
  }, [])
  const now = Math.floor(Date.now() / 1000)

  // Two-step confirm (native confirm() is blocked in the desktop sandbox).
  const [confirmClear, setConfirmClear] = useState(false)
  useEffect(() => {
    if (!confirmClear) return
    const t = window.setTimeout(() => setConfirmClear(false), 4000)
    return () => window.clearTimeout(t)
  }, [confirmClear])

  const clearAll = async () => {
    await voteDb.clearAll()
    forgetWrapKey()
    forgetKeys()
    clearOpened()
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith('rh:') || k.startsWith('redhaven-')) localStorage.removeItem(k)
    } catch { /* private mode */ }
    qc.clear()
    location.reload()
  }

  const side = (
    <SideBox title="preferences">
      <p className="small">Everything here stays in this browser.</p>
      <p className="muted small">storage: {persistent === undefined ? '…' : persistent ? 'saved in this browser' : 'memory only (private mode?) — votes and sessions vanish on reload'}</p>
    </SideBox>
  )

  return (
    <Page side={side}>
      <div className="prefs-page">
        <h1>preferences</h1>

        <h2>votes</h2>
        <label className="pref"><input type="checkbox" checked={relay} onChange={(e) => setRelay(e.target.checked)} /> exchange votes with other readers</label>
        <p className="muted small">Off: votes stay on this device. Relays: {env.nostrRelays.length ? env.nostrRelays.join(', ') : "defaults"}{env.turn ? ' · TURN configured' : ''}.</p>
        {statuses.length > 0 && (
          <table className="sr-table small">
            <thead><tr><th>topic</th><th>readers</th><th>votes known</th><th>rejected</th></tr></thead>
            <tbody>
              {statuses.map((s) => <tr key={s.gate}><td className="mono">{s.gate}</td><td>{s.joined ? s.peers : '—'}</td><td>{s.votes}</td><td>{s.rejected}</td></tr>)}
            </tbody>
          </table>
        )}

        <h2>membership receipts</h2>
        <p className="muted small">Posting or voting needs one check per month. Your wallet signs once and you get a receipt — your posts and votes carry it, so other readers can check it offline.</p>
        <p><a href="#" onClick={(e) => { e.preventDefault(); forgetReceipts(); reload() }}>forget stored receipts</a> <span className="muted small">(next time we first look for a receipt in your earlier posts — no signature needed)</span></p>
        <p className="muted small">Unlocked topics stay unlocked on this device: the key is saved in this browser, tied to your wallet, so locked posts reopen with no signature. Anyone using this browser profile as you could open them until you forget.</p>
        <p><a href="#" onClick={(e) => { e.preventDefault(); void forgetUnlockedKeys().then(() => location.reload()) }}>forget unlocked topics on this device</a></p>

        <h2>vote sessions</h2>
        <p className="muted small">A session lets this browser sign votes for one topic without asking your wallet each time. It expires with your receipt. Revoking one deletes it — your next vote asks for a fresh signature.</p>
        {sessions.length === 0 ? <p className="muted">none</p> : (
          <table className="sr-table small">
            <thead><tr><th>wallet</th><th>topic</th><th>valid</th><th></th></tr></thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td className="mono">{shortAddress(s.holder)}</td>
                  <td className="mono">{s.gate}</td>
                  <td>{s.cert.expiresAt > now ? `until ${new Date(s.cert.expiresAt * 1000).toLocaleString()}` : 'expired'}</td>
                  <td><a href="#" onClick={(e) => { e.preventDefault(); void revokeSession(s.gate, s.holder).then(reload) }}>revoke</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2>sidebar</h2>
        <label className="pref"><input type="checkbox" checked={assetInfo} onChange={(e) => setAssetInfo(e.target.checked)} /> show token info from CoinGecko</label>
        <p className="muted small">Off: only the token's name and symbol are shown. On: CoinGecko sees which token you looked up.</p>

        <h2>filters</h2>
        <label className="pref"><input type="checkbox" checked={filters.hideClear} onChange={(e) => setHideClear(e.target.checked)} /> hide open text in locked topics</label>
        <label className="pref"><input type="checkbox" checked={filters.showStubs} onChange={(e) => setShowStubs(e.target.checked)} /> show a one-line placeholder for hidden posts instead of removing them</label>
        <h3>muted addresses</h3>
        {filters.addresses.length === 0 ? <p className="muted">none</p> : (
          <ul className="plain">{filters.addresses.map((a) => <li key={a} className="mono">{a} <a href="#" onClick={(e) => { e.preventDefault(); unmuteAddress(a) }}>unmute</a></li>)}</ul>
        )}
        <h3>muted communities</h3>
        <p className="muted small">Hide posts by anyone who holds a different topic's token. Add one from any subreddit's hide menu.</p>
        {filters.communities.length === 0 ? <p className="muted">none</p> : (
          <ul className="plain">{filters.communities.map((g) => <li key={gateSpecOf(g)} className="mono">{CHAIN_LABEL[g.chain]} · {shortAddress(g.tokenAddress)} ≥ {g.threshold.toString()} <a href="#" onClick={(e) => { e.preventDefault(); unmuteCommunity(g) }}>unmute</a></li>)}</ul>
        )}

        <h2>local data</h2>
        <p>
          <button
            type="button"
            title="Removes votes, sessions, saved pages and filters from this browser. Nothing online changes."
            onClick={() => {
              if (!confirmClear) {
                setConfirmClear(true)
                return
              }
              setConfirmClear(false)
              void clearAll()
            }}
          >
            {confirmClear ? 'really clear all local data?' : 'clear all local data'}
          </button>
          {confirmClear && <span className="muted small"> Click again to remove your votes, sessions, saved pages and filters from this browser. Nothing online changes.</span>}
        </p>
      </div>
    </Page>
  )
}
