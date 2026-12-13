import type { NextConfig } from "next";

const isExport = Boolean(process.env.NEXT_EXPORT);

const nextConfig: NextConfig = {
  ...(isExport
    ? {
        output: "export" as const,
        trailingSlash: true,
        images: { unoptimized: true },
        pageExtensions: ["tsx", "jsx"] as string[],
      }
    : {
        // The living island is the home page; /tides and the API routes stay as they are.
        async rewrites() {
          return { beforeFiles: [{ source: "/", destination: "/island/index.html" }] };
        },
      }),
};

export default nextConfig;
