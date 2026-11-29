import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
];

const nextConfig: NextConfig = {
  // PDFs are made on the server with react-pdf, using the brand fonts bundled in src/lib/pdf/fonts.
  serverExternalPackages: ["@react-pdf/renderer"],
  // pdfkit loads its built-in fonts and colour profile from disk at run time, which the
  // automatic file tracing misses, so list them here or the PDF fails on Vercel.
  outputFileTracingIncludes: {
    "/api/pdf": ["./src/lib/pdf/fonts/**", "./node_modules/pdfkit/js/standard-fonts/**", "./node_modules/pdfkit/js/data/**"],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
