import type { Metadata } from "next";
import Link from "next/link";
import { Cormorant_Garamond, Noto_Sans_SC, Noto_Serif_SC } from "next/font/google";
import "./globals.css";

const sans = Noto_Sans_SC({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "700"]
});

const serif = Noto_Serif_SC({
  subsets: ["latin"],
  variable: "--font-serif",
  weight: ["400", "600", "700"]
});

const display = Cormorant_Garamond({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600", "700"]
});

export const metadata: Metadata = {
  title: "高级 AI 衣橱 | 私人穿搭规划",
  description: "单人本地私有的 AI 衣橱与穿搭系统"
};

const links = [
  ["首页", "/"],
  ["设置", "/settings"],
  ["衣橱", "/wardrobe"],
  ["搭配", "/outfit"],
  ["收藏", "/favorites"],
  ["博主借鉴", "/inspiration"]
] as const;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className={`${sans.variable} ${serif.variable} ${display.variable}`}>
        <div className="ambient">
          <span className="orb orb-a" />
          <span className="orb orb-b" />
          <span className="orb orb-c" />
        </div>
        <header className="topbar">
          <div className="container topbar-inner">
            <Link href="/" className="brand">
              <span className="brand-en">WARDROBE ATELIER</span>
              <span className="brand-cn">AI 私人穿搭系统</span>
            </Link>
            <nav className="nav-links">
              {links.map(([label, href]) => (
                <Link key={href} href={href}>
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="container app-shell">{children}</main>
      </body>
    </html>
  );
}
