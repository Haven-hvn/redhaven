'use client'

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'verdana, arial, helvetica, sans-serif', fontSize: 13, padding: 24 }}>
        <h1 style={{ fontSize: 18 }}>something broke</h1>
        <p>Try again — if it keeps happening, reload the page.</p>
        <details>
          <summary>Details</summary>
          <p>{error.message}{error.digest ? ` (${error.digest})` : ''}</p>
        </details>
        <p>
          <button type="button" onClick={reset}>try again</button>
        </p>
        <p style={{ color: '#888' }}>Nothing of yours was lost: posts live on the shared shelf, votes in this browser.</p>
      </body>
    </html>
  )
}
