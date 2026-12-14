'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useAccount, useDisconnect } from 'wagmi'
import { useMounted } from '@/hooks/useMounted'
import { useSession } from '@/store/session'
import { openWalletModal } from '@/lib/wallet'
import { shortAddress } from '@/lib/format'
import { subredditPath, userPath } from '@/lib/paths'

/** Old-reddit header: the "my subreddits" bar, the logo and the user strip. */
export function Header({ current }: { current?: string }) {
  const mounted = useMounted()
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const subs = useSession((s) => s.subscriptions)
  const [walletNotice, setWalletNotice] = useState(false)
  const pathname = usePathname()
  // Standalone visitors get a way into Desktop 98 (where wallet + unlocks are
  // shared with the other apps); embedded, the desktop chrome already does that.
  const [standalone, setStandalone] = useState(false)
  useEffect(() => {
    setStandalone(window.parent === window)
  }, [])

  return (
    <div id="header">
      <div id="sr-header-area">
        <ul className="sr-bar">
          <li><Link href="/" className={current === undefined ? 'selected' : ''} aria-current={current === undefined ? 'page' : undefined}>front</Link></li>
          <li>-</li>
          <li><Link href="/subreddits/" aria-current={pathname?.startsWith('/subreddits') ? 'page' : undefined}>all subreddits</Link></li>
          <li>-</li>
          <li><Link href="/random/">random</Link></li>
          {mounted && standalone && (
            <>
              <li>-</li>
              <li>
                <a
                  href="https://web3-desktop.pinme.dev/?app=redhaven"
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open inside Desktop 98 — wallet and unlocks shared with every app"
                >
                  desktop ↗
                </a>
              </li>
            </>
          )}
          {mounted && subs.length > 0 && <li className="sep">|</li>}
          {mounted && subs.map((s) => (
            <li key={s}>
              <Link href={subredditPath(s)} className={current === s ? 'selected' : ''} aria-current={current === s ? 'page' : undefined}>{s}</Link>
            </li>
          ))}
        </ul>
        <Link href="/subreddits/" className="edit-sr">manage »</Link>
      </div>
      <div id="header-bottom-left">
        <Link href="/" id="header-img" aria-label="Forums front page">
          <span className="logo-mark" aria-hidden>▲</span>
          <span className="logo-word">forums</span>
        </Link>
        {current && (
          <span className="pagename redditname">
            <Link href={subredditPath(current)}>{current}</Link>
          </span>
        )}
        <ul className="tabmenu-top">
          <li><Link href="/subreddits/" aria-current={pathname?.startsWith('/subreddits') ? 'page' : undefined}>subreddits</Link></li>
          <li><Link href="/prefs/" aria-current={pathname?.startsWith('/prefs') ? 'page' : undefined}>preferences</Link></li>
        </ul>
      </div>
      <div id="header-bottom-right">
        {!mounted ? (
          <span className="user">…</span>
        ) : isConnected && address ? (
          <>
            <span className="user">
              <Link href={userPath(address)} title={address}>{shortAddress(address)}</Link>
            </span>
            <span className="separator">|</span>
            <a href="#" onClick={(e) => { e.preventDefault(); disconnect() }}>log out</a>
          </>
        ) : (
          <span className="user">
            Want to vote or post?{' '}
            <a href="#" onClick={(e) => { e.preventDefault(); void openWalletModal().then((ok) => { if (!ok) setWalletNotice(true) }) }}>
              connect wallet
            </a>
            {walletNotice && <span className="error" role="alert"> Wallet connection isn\'t available here right now — please try again later.</span>}
          </span>
        )}
      </div>
    </div>
  )
}
