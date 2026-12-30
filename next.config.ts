import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@remotion/renderer", "@remotion/bundler", "ws", "@breezystack/lamejs"],
};

export default nextConfig;
