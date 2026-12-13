'use client'

import Link from 'next/link'
import { Suspense, useEffect, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { isListingSort, type ListingSort } from '@redhaven/vote-core'
import { useFrontpage, subredditOf } from '@/hooks/useSubreddit'
import { useOpenVotesMany } from '@/hooks/useVotes'
import { Page } from '@/components/Page'
import { TabMenu } from '@/components/TabMenu'
import { Listing } from '@/components/Listing'
import { RateLimitNotice } from '@/components/RateLimitNotice'
import { SideBox, SubmitButtons } from '@/components/Sidebar'
import { frontpagePath } from '@/lib/paths'
import { parsePage } from '@/lib/ranking'
import { clockFrom } from '@/lib/time'
import { pluralize } from '@/lib/format'

export default function FrontPage() {
  return (
    <Suspense fallback={<Page><p className="empty">loading…</p></Page>}>
      <Front />
    </Suspense>
  )
}

function Front() {
  const params = useSearchParams()
  const router = useRouter()
  // Desktop 98 deep link (?entityKey=… on a cold open): go straight to that
  // submission; the comments page resolves the subreddit from the key alone.
  const deepLinkedRef = useRef(false)
  useEffect(() => {
    const entityKey = params.get('entityKey')
    if (deepLinkedRef.current) return
    if (entityKey && /^0x[0-9a-fA-F]{64}$/.test(entityKey)) {
      deepLinkedRef.current = true
      router.replace(`/comments/?id=${entityKey.toLowerCase()}`)
      return
    }
    // Folder-only deep link (Desktop 98 side-by-side boards): the desktop
    // gateKey IS a board-core gate spec, which subreddit resolution accepts.
    const gateKey = params.get('gateKey')
    const m = gateKey ? /^gate:(\d+):(0x[0-9a-fA-F]{40}):(\d+)$/.exec(gateKey) : null
    if (m && BigInt(m[3]) > 0n) {
      deepLinkedRef.current = true
      router.replace(`/r/?s=${encodeURIComponent(gateKey!)}`)
    }
  }, [params, router])
  const sortParam = params.get('sort')
  const sort: ListingSort = isListingSort(sortParam) ? sortParam : 'hot'
  const page = parsePage(params.get('p'))
  const { index, currentBlock, loadMore } = useFrontpage()
  const gates = index.data ? [...index.data.boards.values()].map((b) => b.ref.gate) : []
  useOpenVotesMany(gates)

  const side = (
    <>
      <SubmitButtons />
      <SideBox title="the front page">
        <p className="small">Every topic at once. A topic is built around a token: hold it to read locked posts, post, comment and vote.</p>
        {index.data && <p className="muted small">{pluralize(index.data.boards.size, 'subreddit')} · {pluralize(index.data.folded.length, 'live submission')}</p>}
        <p className="small"><Link href="/subreddits/">browse subreddits</Link> · <Link href="/subreddits/create/">create one</Link></p>
      </SideBox>
    </>
  )

  return (
    <Page side={side}>
      <TabMenu sort={sort} hrefFor={(s) => frontpagePath(s)} />
      {index.isError && <RateLimitNotice error={index.error} />}
      {index.isLoading && !index.data && <p className="empty">loading the front page…</p>}
      {index.data && (
        <Listing
          folded={index.data.folded}
          threads={index.data.threads}
          subFor={(t) => subredditOf(index.data!, t)}
          sort={sort}
          page={page}
          clock={clockFrom(currentBlock)}
          {...(currentBlock !== undefined ? { currentBlock } : {})}
          hrefForPage={(p) => frontpagePath(sort, p)}
          showSubreddit
          {...(index.data.truncated ? { truncated: true, onMore: () => void loadMore() } : {})}
          emptyCopy="Nothing posted yet. Hold a topic's token and post the first."
        />
      )}
    </Page>
  )
}
