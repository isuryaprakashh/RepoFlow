import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RepoFlow — data-flow diagrams from any GitHub repo",
  description: "Paste a GitHub repo and get a clear, hand-drawn data-flow diagram you can open and edit in Excalidraw.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
