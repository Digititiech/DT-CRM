import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  output: "standalone",
  // Email channel libraries run as plain Node modules on the server.
  serverExternalPackages: ["imapflow", "mailparser"],
  // A new id per build: a tab left open from before a deploy reloads itself
  // instead of failing with "Failed to find Server Action".
  deploymentId: process.env.NEXT_DEPLOYMENT_ID || `b${Date.now().toString(36)}`,
  // Campaign videos (WhatsApp takes up to 16 MB), template files and several chat attachments at once go through server actions.
  experimental: { serverActions: { bodySizeLimit: "64mb" } },
  // IndexNow looks for its proof at the root: /<key>.txt
  async rewrites() {
    return [{ source: "/:key([0-9a-f]{32}).txt", destination: "/indexnow/:key" }];
  },
  // The automations page moved into settings (owner, 2026-12-26).
  async redirects() {
    return [{ source: "/automations/:path*", destination: "/settings/automations/:path*", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
