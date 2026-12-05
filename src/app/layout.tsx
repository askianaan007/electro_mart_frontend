import type { Metadata, Viewport } from 'next';
import { Inter, Geist_Mono } from 'next/font/google';
import { QueryProvider } from '@/providers/query-provider';
import { ThemeProvider } from '@/providers/theme-provider';
import { ThemedToaster } from '@/providers/themed-toaster';
import { AuthRefreshProvider } from '@/providers/auth-refresh-provider';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Electro Mart',
  description: 'ERP & Customer Ordering System',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${geistMono.variable} font-sans h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col bg-background text-foreground print:block font-sans">
        <ThemeProvider>
          <QueryProvider>
            <AuthRefreshProvider>
              {children}
              <ThemedToaster />
            </AuthRefreshProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
