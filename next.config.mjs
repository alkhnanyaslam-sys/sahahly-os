/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack: (config) => {
    // unzipper 0.12.5 (إصلاح Zip Slip، عبر exceljs) بيستورد
    // @aws-sdk/client-s3 اختياريًا داخل Open.s3() بس — مسار مش مستخدم
    // أصلًا (استيراد الطلاب بيقرا ملف المدرس في المتصفح بـJSZip).
    // من غير الـalias ده webpack بيوقف البناء على peer مش مثبّت.
    config.resolve.alias["@aws-sdk/client-s3"] = false;
    return config;
  },
  poweredByHeader: false,
  async rewrites() {
    // واتساب بيتجاهل صورة OG أحيانًا لو رابطها API من غير امتداد؛
    // الرابط العام .jpg جديد (بيكسر كاش المعاينة القديم) وبيوصل لنفس
    // صورة اللوجو الرسمي لوحده على كحلي من غير نسخة تانية تتلخبط.
    return [
      {
        source: "/brand/og-nazemly-logo-navy-20261231.jpg",
        destination: "/api/og-image",
      },
    ];
  },
  // pdfjs والكانفس بيتحمّلوا وقت التشغيل، فلازم يفضلوا بره الحزمة.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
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
    // CSP (فحص أمن 2026-12-28): لا سكربتات/موارد خارجية غير مصرحة.
    // 'unsafe-inline' للسكربت لازم لسكربتات Next المضمّنة (RSC/الثيم/JSON-LD)
    // بدون nonce (الـnonce يفرض رندر ديناميكي ويكسر الستاتيك)؛ الحماية هنا
    // منع أي مصدر خارجي. الخطوط مستضافة ذاتيًا (next/font)، والصور/الملفات
    // من Supabase Storage، واتصال المتصفح بـSupabase (https+wss) فقط.
    const isDev = process.env.NODE_ENV === "development";
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://*.supabase.co",
      "media-src 'self' blob: https://*.supabase.co",
      "font-src 'self' data:",
      `connect-src 'self' https://*.supabase.co wss://*.supabase.co${isDev ? " ws://localhost:* http://localhost:*" : ""}`,
      "frame-src 'self' blob: https://*.supabase.co",
      "frame-ancestors 'none'",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      ...(isDev ? [] : ["upgrade-insecure-requests"]),
    ].join("; ");
    return [
      {
        // ملف الـservice worker وصفحة الأوفلاين: إعادة تحقق دائمًا حتى لا
        // يحبس كاش CDN إصدارًا قديمًا من منطق الأوفلاين (PWA 2026-12-28).
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/offline.html",
        headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
      },
      {
        // أصول الهوية العامة ثابتة: كاش CDN طويل (توسع 2026-12-28).
        source: "/brand/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), midi=(), display-capture=()",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
        ],
      },
    ];
  },
};

export default nextConfig;
