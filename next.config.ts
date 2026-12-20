import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Production: ensure strict mode and no dev-only behavior
  reactStrictMode: true,
  serverExternalPackages: ["pdf-parse"],
  async redirects() {
    return [
      { source: "/get-started", destination: "/sign-up", permanent: false },
      { source: "/start", destination: "/sign-up", permanent: false },
      { source: "/join", destination: "/sign-up", permanent: false },
      { source: "/register", destination: "/sign-up", permanent: false },
      { source: "/create-account", destination: "/sign-up", permanent: false },
      { source: "/signup", destination: "/sign-up", permanent: false },
      { source: "/sign_up", destination: "/sign-up", permanent: false },
      { source: "/login", destination: "/sign-in", permanent: false },
      { source: "/signin", destination: "/sign-in", permanent: false },
      { source: "/sign_in", destination: "/sign-in", permanent: false },
      { source: "/log-in", destination: "/sign-in", permanent: false },
      { source: "/pricing", destination: "/billing", permanent: false },
      { source: "/plans", destination: "/billing", permanent: false },
      { source: "/contact", destination: "/feedback", permanent: false },
      { source: "/contact-us", destination: "/feedback", permanent: false },
      { source: "/support", destination: "/feedback", permanent: false },
      { source: "/help", destination: "/feedback", permanent: false },
      { source: "/book-demo", destination: "/feedback", permanent: false },
      // Demo decks, one per funding blocker (Claude artifacts; each must be shared "anyone with the link").
      // Temporary redirects, so a deck can be swapped without breaking links already sent.
      { source: "/demo/complexity", destination: "https://claude.ai/artifact/HcnY9ZdBwRyiTZkvhZqKhM", permanent: false },
      { source: "/demo/risk", destination: "https://claude.ai/artifact/BwuxYsz7kvcRC6Efp1P8yp", permanent: false },
      { source: "/demo/time", destination: "https://claude.ai/artifact/Jfkj7UBi2waRDiuCfwjvbm", permanent: false },
      { source: "/demo", destination: "/alternatives", permanent: false },
    ];
  },
  turbopack: {
    root: process.cwd(),
  },
  // Optional: use "standalone" for Docker/self-hosted to reduce output size
  // output: "standalone",
};

export default nextConfig;
