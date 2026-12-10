import "./globals.css";
import Link from "next/link";
import AdminBar from "@/components/AdminBar";

export const metadata = {
  title: "UkeZaraa Hub",
  description: "Publishing studio for the original animated stories of the UkeZaraa channel.",
  icons: { icon: "/icon.png", apple: "/icon.png" },
  appleWebApp: { capable: true, title: "UkeZaraa", statusBarStyle: "black-translucent" },
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#0d0a1c" };

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR">
      <body>
        <header className="top">
          <Link href="/" className="brand">
            <img src="/icon.png" alt="" width={34} height={34} />
            <span>UkeZaraa <em>Hub</em></span>
          </Link>
          <nav>
            <Link href="/studio">Estúdio</Link>
            <Link href="/agenda">Agenda</Link>
            <Link href="/stories">Stories</Link>
            <Link href="/biblioteca">Biblioteca</Link>
            <Link href="/metricas">Métricas</Link>
            <Link href="/conexoes">Conexões</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <AdminBar />
          </nav>
        </header>
        <main>{children}</main>
        <footer className="foot">
          <Link href="/terms">Terms of Service</Link>
          <span>·</span>
          <Link href="/privacy">Privacy Policy</Link>
          <span>·</span>
          <span>© {new Date().getFullYear()} UkeZaraa</span>
        </footer>
      </body>
    </html>
  );
}
