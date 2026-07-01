import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Project ARKA | ISRO Solar Flare Monitor",
  description: "Automated Solar Flare Nowcasting and Forecasting Pipeline Dashboard for Aditya-L1 Mission Control.",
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
