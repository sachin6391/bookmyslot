import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { ToastProvider } from "@/components/toast";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "BookMySlot — appointment booking for salons, gyms and consultants",
  description: "Let customers book and pay for appointments online. Live dashboard, reminders and analytics.",
};

export const viewport: Viewport = { themeColor: "#4f46e5" };

// Geist is self-hosted from the `geist` package: no request to Google Fonts at build or run time.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
