import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 미리보기 화면에 개발용 배지가 겹치지 않도록 한다.
  devIndicators: false,
};

export default nextConfig;
