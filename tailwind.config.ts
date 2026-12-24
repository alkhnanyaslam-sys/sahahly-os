import type { Config } from "tailwindcss";

const config: Config = {
  // الوضع الليلي بكلاس .dark على <html> (زر التبديل)، مش تفضيل نظام التشغيل.
  darkMode: ["class"],
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/config/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        /* سلّم العلامة المعتمد: أزرق كهربائي/ملكي. الاسم sky باقٍ لتوافق
           الكلاسات الحالية في كل الصفحات (طالب/مدرس/مالك) فيعيد تلوينها كلها. */
        sky: {
          50: "#EFF6FF",
          100: "#DBEAFE",
          200: "#BFDBFE",
          300: "#93C5FD",
          400: "#60A5FA",
          500: "#3B82F6",
          600: "#2563EB",
          700: "#1D4ED8",
          800: "#1E40AF",
          900: "#1E3A8A",
        },
        /* أسماء صريحة للهوية المعتمدة للاستخدام الجديد. */
        brand: {
          DEFAULT: "#2563EB",
          deep: "#1D4ED8",
          soft: "#EFF6FF",
          teal: "#0AA88F",
          violet: "#7C6CE8",
          amber: "#F2A93B",
        },
        navy: {
          DEFAULT: "#0C1A36",
          700: "#16345E",
          800: "#10294D",
          900: "#0C1A36",
          950: "#071426",
        },
        /* الأسطح والأحبار: كلها من متغيّر واحد، فتشتغل في الوضعين بلا استثناءات. */
        surface: {
          DEFAULT: "rgb(var(--surface) / <alpha-value>)",
          raised: "rgb(var(--surface-2) / <alpha-value>)",
          muted: "rgb(var(--surface-muted) / <alpha-value>)",
        },
        line: {
          DEFAULT: "rgb(var(--line) / <alpha-value>)",
          strong: "rgb(var(--line-strong) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--ink) / <alpha-value>)",
          soft: "rgb(var(--ink-soft) / <alpha-value>)",
          muted: "rgb(var(--ink-muted) / <alpha-value>)",
        },
        success: {
          50: "#F0FDF4",
          100: "#DCFCE7",
          600: "#16A34A",
          700: "#15803D",
        },
        danger: {
          50: "#FEF2F2",
          100: "#FEE2E2",
          600: "#DC2626",
          700: "#B91C1C",
        },
        warning: {
          50: "#FFFBEB",
          100: "#FEF3C7",
          600: "#D97706",
          700: "#B45309",
        },
        whatsapp: {
          DEFAULT: "#25D366",
          hover: "#1FB855",
          deep: "#128C7E",
        },
        /* بوابة المالك: لون واحد لكل دور، مفيش hex جوّه الصفحات. */
        owner: {
          ink: "#0C1A36",
          body: "#475569",
          muted: "#64748B",
          canvas: "#FBFAF7",
          line: { DEFAULT: "#E2E8F0", soft: "#EDF2F7", faint: "#F1F5F9", strong: "#CBD5E1" },
          surface: { muted: "#F8FAFC", hover: "#EFF6FF", tint: "#FFFFFF" },
          brand: {
            DEFAULT: "#2563EB",
            deep: "#1D4ED8",
            soft: "#3B82F6",
            mid: "#1D4ED8",
            tint: "#EFF6FF",
            "tint-soft": "#F5F9FF",
            line: "#DBEAFE",
            "line-strong": "#BFDBFE",
          },
          success: { DEFAULT: "#17603a", tint: "#edf9f1", line: "#d7eadf", dot: "#2b9b61" },
          danger: { DEFAULT: "#a3322b", tint: "#fff1f0", line: "#f3d1d1" },
          warning: { DEFAULT: "#77551c", tint: "#fffaf0", line: "#f0d8ae" },
        },
      },
      fontFamily: {
        sans: ["var(--font-plex-arabic)", "IBM Plex Sans Arabic", "Rubik", "system-ui", "sans-serif"],
        display: ["var(--font-plex-arabic)", "IBM Plex Sans Arabic", "Rubik", "system-ui", "sans-serif"],
        latin: ["var(--font-rubik)", "system-ui", "sans-serif"],
      },
      /* سلّم مقاسات واحد: عرض، عنوان قسم، مقدمة، نص، تعليق. */
      fontSize: {
        display: ["clamp(1.9rem, 3.6vw, 2.75rem)", { lineHeight: "1.24", letterSpacing: "-0.004em" }],
        title: ["clamp(1.5rem, 2.4vw, 1.95rem)", { lineHeight: "1.35" }],
        lead: ["1.0625rem", { lineHeight: "2" }],
        body: ["0.9375rem", { lineHeight: "1.9" }],
        caption: ["0.8125rem", { lineHeight: "1.75" }],
      },
      borderRadius: {
        control: "0.75rem",
        card: "1.125rem",
        panel: "1.5rem",
        pill: "999px",
      },
      boxShadow: {
        card: "var(--shadow-card)",
        raised: "var(--shadow-raised)",
        pop: "var(--shadow-pop)",
        accent: "var(--shadow-accent)",
        /* حدّ داخلي أفتح بدرجة على الحافة العلوية: العمق هنا، لا في الهالات. */
        edge: "inset 0 1px 0 0 var(--card-hi)",
      },
      transitionTimingFunction: {
        smooth: "var(--ease)",
      },
      transitionDuration: {
        120: "120ms",
        200: "200ms",
        320: "320ms",
      },
      maxWidth: {
        page: "80rem",
      },
      keyframes: {
        "rise-in": {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "none" },
        },
      },
      animation: {
        "rise-in": "rise-in 420ms var(--ease) both",
      },
    },
  },
  plugins: [],
};

export default config;
