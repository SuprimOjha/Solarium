import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Solarium Observer",
  description: "Read-only telemetry explorer for the Solarium C++20 simulation engine.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
