import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { Providers } from "@/components/providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Subscriptly — Recurring Revenue Intelligence",
  description:
    "Explainable churn prediction, retention playbooks and cohort analytics for B2B SaaS. Powered by a calibrated ML model with exact SHAP attributions.",
  keywords: [
    "Subscriptly",
    "churn prediction",
    "SaaS analytics",
    "MRR",
    "retention",
    "explainable AI",
    "SHAP",
  ],
  authors: [{ name: "Subscriptly" }],
  openGraph: {
    title: "Subscriptly — Recurring Revenue Intelligence",
    description: "Explainable churn prediction and retention analytics for B2B SaaS.",
    siteName: "Subscriptly",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Subscriptly — Recurring Revenue Intelligence",
    description: "Explainable churn prediction and retention analytics for B2B SaaS.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <Providers>{children}</Providers>
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
