import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { SiteNavbar } from "@/components/SiteNavbar";
import { CartProvider } from "@/components/CartContext";
import { CartSidebar } from "@/components/CartSidebar";
import AdminSessionSync from "@/components/admin/AdminSessionSync";
import ScrollGlide from "@/components/ui/scroll-glide";
import { MotionPreferencesProvider } from "@/components/motion-preferences";


export const metadata: Metadata = {
  title: "Susanoo | Sites e projetos digitais",
  description: "Encontre um site para seu negócio ou acompanhe seu projeto digital, da primeira conversa à publicação.",
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png" }],
    shortcut: [{ url: "/favicon.png", type: "image/png" }],
    apple: [{ url: "/favicon.png", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className="dark" suppressHydrationWarning>
      <body className="antialiased min-h-screen flex flex-col bg-background text-foreground" suppressHydrationWarning>
        <CartProvider>
          <AdminSessionSync />
          <MotionPreferencesProvider>
            <ThemeProvider>
              <ScrollGlide />
              <SiteNavbar />
              <CartSidebar />
              {children}
            </ThemeProvider>
          </MotionPreferencesProvider>
        </CartProvider>
      </body>
    </html>
  );
}
