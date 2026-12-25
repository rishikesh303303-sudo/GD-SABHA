const endpoint = process.env.VITE_API_URL?.trim();
if (!endpoint) throw Error("Set VITE_API_URL to your Render HTTPS origin in Vercel.");
const api = new URL(endpoint);
if (api.protocol !== "https:" || api.origin !== endpoint.replace(/\/$/, ""))
  throw Error("VITE_API_URL must be an HTTPS origin without /api or other paths.");

export const config = {
  framework: "vite",
  installCommand: "npm ci",
  buildCommand: "npm run build",
  outputDirectory: "frontend/dist",
  rewrites: [
    { source: "/api/:path*", destination: api.origin + "/api/:path*" },
  ],
  headers: [{
    source: "/(.*)",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
    ],
  }],
};
