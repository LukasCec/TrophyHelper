import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { I18nProvider } from "@/lib/i18n";
import "./globals.css";

export const metadata: Metadata = {
  title: "TrophyHelper – Steam achievement tracker",
  description: "Track achievements in your Steam games. Everything is stored locally in your browser.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body>
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
