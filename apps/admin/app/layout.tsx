import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gappy Admin - Dynamic Pricing Optimizer",
  description: "Internal pricing analytics and recommendation tool",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
