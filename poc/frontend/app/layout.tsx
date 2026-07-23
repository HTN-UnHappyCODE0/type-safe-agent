import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TypeSafe Agent RPC — PoC",
  description: "End-to-end type safety between .NET AI Agents and Next.js via SignalR",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
