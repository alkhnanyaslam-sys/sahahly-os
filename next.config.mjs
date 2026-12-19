/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // pdf-to-img بيحمّل pdfjs والكانفس وقت التشغيل، فلازم يفضلوا بره الحزمة.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  // ملف الـworker والخطوط بیتحمّلوا وقت التشغيل من غير import ثابت، فلازم نضمّنهم.
  outputFileTracingIncludes: {
    "/api/submissions/**": [
      "./node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/**",
      "./node_modules/.pnpm/@napi-rs+canvas*/**",
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
        pathname: "/storage/v1/object/**",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
