import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TrophyHelper – Steam achievement tracker",
  description: "Sleduj achievementy vo svojich Steam hrách. Všetko sa ukladá lokálne v prehliadači.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sk">
      <body>{children}</body>
    </html>
  );
}
