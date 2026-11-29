import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "수학 답지 라이브러리",
  description:
    "학생·반·카테고리별 수학 답지를 등록하고, 빠르게 찾아 열람하며, 메모까지 남기는 개인용 답지 관리 앱",
};

export const viewport: Viewport = {
  themeColor: "#4f46e5",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
