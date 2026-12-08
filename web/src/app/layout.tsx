import type { Metadata } from "next";
import { Inter_Tight, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const sans = Inter_Tight({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "camhub",
};

const RootLayout = ({ children }: { readonly children: ReactNode }) => (
  <html lang="pt-BR" className={`${sans.variable} ${mono.variable}`}>
    <body>{children}</body>
  </html>
);

export default RootLayout;
