import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/config/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        sky: {
          50: "#F0F9FF",
          100: "#E0F2FE",
          200: "#BAE6FD",
          300: "#7DD3FC",
          400: "#38BDF8",
          500: "#0EA5E9",
          600: "#0284C7",
          700: "#0369A1",
          800: "#075985",
          900: "#0C4A6E",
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
          ink: "#15243b",
          body: "#52647c",
          muted: "#718198",
          canvas: "#f5f8fc",
          line: { DEFAULT: "#dce6f2", soft: "#e8eef6", faint: "#edf1f6", strong: "#c4d2e4" },
          surface: { muted: "#f7f9fc", hover: "#f1f5fa", tint: "#fafcff" },
          brand: {
            DEFAULT: "#174ea6",
            deep: "#123f88",
            soft: "#2e67bb",
            mid: "#3768aa",
            tint: "#eaf2ff",
            "tint-soft": "#f3f7ff",
            line: "#d9e6f7",
            "line-strong": "#c7ddff",
          },
          success: { DEFAULT: "#17603a", tint: "#edf9f1", line: "#d7eadf", dot: "#2b9b61" },
          danger: { DEFAULT: "#a3322b", tint: "#fff1f0", line: "#f3d1d1" },
          warning: { DEFAULT: "#77551c", tint: "#fffaf0", line: "#f0d8ae" },
        },
      },
      fontFamily: {
        sans: ["var(--font-cairo)", "Tajawal", "system-ui", "sans-serif"],
        display: ["var(--font-cairo)", "Tajawal", "system-ui", "sans-serif"],
        latin: ["var(--font-inter)", "system-ui", "sans-serif"],
      },
      /* سلّم مقاسات واحد: عرض، عنوان قسم، مقدمة، نص، تعليق. */
      fontSize: {
        display: ["clamp(2.05rem, 4.4vw, 3.3rem)", { lineHeight: "1.24", letterSpacing: "-0.004em" }],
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
