import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import './globals.css'
import { Providers } from '@/components/Providers'

export const viewport: Viewport = {
  themeColor: '#ffffff',
}

export const metadata: Metadata = {
  metadataBase: new URL('https://redhaven.pinme.dev'),
  title: 'Forums',
  description: 'Shared posts sorted by votes into topics. Connect a wallet only if you want to post or vote.',
  icons: { icon: '/icon.svg' },
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: 'Forums',
    description: 'Shared posts sorted by votes into topics. Connect a wallet only if you want to post or vote.',
    images: ['/og.png'],
  },
  twitter: { card: 'summary_large_image', images: ['/og.png'] },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
        <div className="footer-parent">
          <div className="footer">
            <p className="bottommenu">
              Forums reads the same shared posts as the Imageboard — votes are kept by readers of this page, so scores may differ between the two boards.{' '}
              <a href="https://github.com/Haven-hvn" target="_blank" rel="noreferrer noopener">source</a>
            </p>
          </div>
        </div>
      </body>
    </html>
  )
}
