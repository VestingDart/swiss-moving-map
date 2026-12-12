import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Kiosk displays: keep the dev overlay badge out of the picture.
  devIndicators: false,
};

export default nextConfig;
