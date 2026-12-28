import path from "node:path";
import type { NextConfig } from "next";

const ndarrayPixelsBrowserPath = path.resolve(
  process.cwd(),
  "node_modules/ndarray-pixels/dist/ndarray-pixels-browser.js"
);

const nextConfig: NextConfig = {
  ...(process.platform === "win32" ? { outputFileTracingRoot: process.cwd() } : {}),
  transpilePackages: [
    "clothsy-ai",
    "@gltf-transform/core",
    "@gltf-transform/extensions",
    "@gltf-transform/functions",
    "property-graph",
    "ktx-parse",
    "ndarray",
    "ndarray-ops",
    "ndarray-lanczos",
    "ndarray-pixels",
  ],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, max-age=0, must-revalidate",
          },
        ],
      },
      {
        source: "/product/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, max-age=0, must-revalidate",
          },
        ],
      },
    ];
  },
  webpack: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.alias = {
      ...config.resolve.alias,
      sharp$: false,
      "onnxruntime-node$": false,
      "ndarray-pixels$": ndarrayPixelsBrowserPath,
      "ndarray-pixels": ndarrayPixelsBrowserPath,
    };
    return config;
  },
};

export default nextConfig;
