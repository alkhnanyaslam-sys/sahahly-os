import type { ReactNode } from "react";

/**
 * أيقونات الديمو المعتمد حرفيًا — نفس مسارات SVG في icon() بمصدر الديمو
 * (stroke 1.8، viewBox 24) بدل Lucide داخل لوحة المدرس فقط.
 * الخارجي (الواجهة والدخول والتسجيل) لا يلمسه هذا المكوّن.
 */
const PATHS: Record<string, ReactNode> = {
  home: <><path d="M4 11.5 12 4l8 7.5"/><path d="M6.5 9.5V20h11V9.5"/><path d="M10 20v-5h4v5"/></>,
  target: <><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/></>,
  book: <><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.7A1.7 1.7 0 0 0 5 19.7Z"/><path d="M5 18.5V4.5"/><path d="M9 7.5h6"/></>,
  wallet: <><rect x="3.5" y="6" width="17" height="13" rx="3"/><path d="M3.5 10h17"/><circle cx="16.8" cy="14.8" r="1.2" fill="currentColor" stroke="none"/></>,
  crown: <><path d="M4 17.5 5.6 8l4.6 3.6L12 6l1.8 5.6L18.4 8 20 17.5Z"/><path d="M5 20.5h14"/></>,
  flag: <><path d="M6 21V4"/><path d="M6 5c3-1.8 5 1.6 8 .2 2.2-1 4-.6 4-.6v7.4s-1.8-.4-4 .6c-3 1.4-5-2-8-.2"/></>,
  bolt: <><path d="M13 2.8 5.2 13.2H11L9.8 21.2 18.8 10H13Z"/></>,
  database: <><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8v-13"/><path d="M4.5 12c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8"/></>,
  spark: <><path d="M12 3.5 13.8 9 19.5 10.5 13.8 12 12 17.5 10.2 12 4.5 10.5 10.2 9Z"/><path d="M18.8 15.8l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7Z"/></>,
  calendar: <><rect x="4" y="5.5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><path d="m9.5 15.5 2 2 3.5-4"/></>,
  clock: <><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/></>,
  clipboard: <><rect x="6" y="4.5" width="12" height="16.5" rx="2.5"/><path d="M9.5 4.5a2.5 2.5 0 0 1 5 0"/><path d="m9.3 14.5 2 2 3.6-4.2"/></>,
  grad: <><path d="M2.8 9.3 12 5l9.2 4.3L12 13.6Z"/><path d="M6.5 11.3v4.6c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8v-4.6"/><path d="M21.2 9.3v5.2"/></>,
  users: <><circle cx="9" cy="8.5" r="3.4"/><path d="M3.5 19.5c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><circle cx="16.8" cy="9.5" r="2.7"/><path d="M16.2 14.9c2.3.2 3.9 1.7 4.4 4.1"/></>,
  layers: <><path d="m12 3.8 8.5 4.4L12 12.6 3.5 8.2Z"/><path d="m4.3 12.7 7.7 4 7.7-4"/><path d="m4.3 16.7 7.7 4 7.7-4"/></>,
  pen: <><path d="M15.8 4.6a2.1 2.1 0 0 1 3 3L8.6 17.8 4.5 19l1.2-4.1Z"/><path d="m13.8 6.6 3.6 3.6"/></>,
  chart: <><path d="M4 4v16h16"/><path d="m7 15.5 4-4.5 3 2.5 4.5-5.5"/><path d="M15.2 8h3.3v3.3"/></>,
  bars: <><path d="M5 20v-6M10 20V9M15 20v-9M20 20V5"/></>,
  gear: <><circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v2.6M12 17.9v2.6M3.5 12h2.6M17.9 12h2.6M6 6l1.8 1.8M16.2 16.2 18 18M18 6l-1.8 1.8M7.8 16.2 6 18"/></>,
  search: <><circle cx="11" cy="11" r="6.5"/><path d="m20.5 20.5-4.8-4.8"/></>,
  bell: <><path d="M6 16.5v-5a6 6 0 0 1 12 0v5l1.6 3H4.4Z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/></>,
  help: <><circle cx="12" cy="12" r="8.7"/><path d="M9.6 9.4A2.6 2.6 0 1 1 12 12.6v1.2"/><circle cx="12" cy="16.9" r="1.1" fill="currentColor" stroke="none"/></>,
  flame: <><path d="M12 3.2c.6 3.4-1.2 5-2.7 6.6C7.9 11.3 6.8 12.8 6.8 15a5.2 5.2 0 0 0 10.4 0c0-2-1-3.4-2-4.8-.3 1-1 1.8-2 2.2.4-3-.2-6.4-1.2-9.2Z"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  check: <><path d="m4.5 12.8 5 5L19.5 7"/></>,
  x: <><path d="m6 6 12 12M18 6 6 18"/></>,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 6 7.5-6"/></>,
  shield: <><path d="M12 3.5 5 6v5.5c0 4.6 3 7.6 7 9 4-1.4 7-4.4 7-9V6Z"/><path d="m9 11.8 2.2 2.2 4-4.4"/></>,
  heart: <><path d="M12 20.3C6.4 16.6 3.8 13.4 3.8 10A4.4 4.4 0 0 1 12 7.2 4.4 4.4 0 0 1 20.2 10c0 3.4-2.6 6.6-8.2 10.3Z"/></>,
  atom: <><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9" ry="3.8"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(120 12 12)"/></>,
  flask: <><path d="M10 3.5h4M10.8 3.5v5.2L5.6 18a2 2 0 0 0 1.8 3h9.2a2 2 0 0 0 1.8-3L13.2 8.7V3.5"/><path d="M8 14.5h8"/></>,
  dna: <><path d="M8 3.5c0 5 8 5 8 8.5S8 16.5 8 20.5M16 3.5c0 5-8 5-8 8.5s8 4.5 8 8.5"/><path d="M8.8 6.5h6.4M8.8 17.5h6.4M9.8 12h4.4"/></>,
  landmark: <><path d="m3.5 9.5 8.5-5 8.5 5"/><path d="M5.5 9.5v8M10 9.5v8M14 9.5v8M18.5 9.5v8"/><path d="M3.5 20.5h17M4 17.5h16"/></>,
  globe: <><circle cx="12" cy="12" r="8.7"/><path d="M3.3 12h17.4M12 3.3c2.4 2.5 3.6 5.4 3.6 8.7s-1.2 6.2-3.6 8.7c-2.4-2.5-3.6-5.4-3.6-8.7s1.2-6.2 3.6-8.7Z"/></>,
  play: <><circle cx="12" cy="12" r="8.7"/><path d="M10.2 8.7v6.6L15.6 12Z" fill="currentColor" stroke="none"/></>,
  sliders: <><path d="M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="12" r="2.2"/><circle cx="18" cy="17" r="2.2"/></>,
  trophy: <><path d="M7.5 4.5h9V10a4.5 4.5 0 0 1-9 0Z"/><path d="M7.5 6H4.8a2.8 2.8 0 0 0 3 4.4M16.5 6h2.7a2.8 2.8 0 0 1-3 4.4"/><path d="M12 14.5V18M8.5 20.5h7M10 18h4l.6 2.5H9.4Z"/></>,
  bot: <><rect x="5" y="8.5" width="14" height="10.5" rx="3"/><path d="M12 8.5V5M12 5h.01"/><circle cx="9.3" cy="13.4" r="1.15" fill="currentColor" stroke="none"/><circle cx="14.7" cy="13.4" r="1.15" fill="currentColor" stroke="none"/><path d="M9.8 16.4h4.4"/></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.8 3.8v4.4h-4.4"/></>,
  doc: <><path d="M7 3.5h6.5L18 8v12.5H7Z"/><path d="M13.5 3.5V8H18"/><path d="M9.8 13h5M9.8 16.5h5"/></>,
  upload: <><path d="M12 16V5M7.5 9.5 12 5l4.5 4.5"/><path d="M4.5 19.5h15"/></>,
  star: <><path d="m12 4 2.3 4.9 5.3.7-3.9 3.7 1 5.3-4.7-2.6-4.7 2.6 1-5.3L4.4 9.6l5.3-.7Z"/></>,
  map: <><path d="m9 4.5-5 2v13l5-2 6 2 5-2v-13l-5 2Z"/><path d="M9 4.5v13M15 6.5v13"/></>,
  pin: <><path d="M12 21s-6.5-5.4-6.5-10.4a6.5 6.5 0 0 1 13 0C18.5 15.6 12 21 12 21Z"/><circle cx="12" cy="10.4" r="2.4"/></>,
  lock: <><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></>,
  eye: <><path d="M3 12s3.4-5.5 9-5.5S21 12 21 12s-3.4 5.5-9 5.5S3 12 3 12Z"/><circle cx="12" cy="12" r="3"/></>,
  send: <><path d="M20.5 3.8 10.8 13.5M20.5 3.8 14.6 20.2l-3.8-6.7L4 9.7Z"/></>,
  qr: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><path d="M14 14h2.5v2.5H14zM18 18h2v2h-2zM14 19.5h.01M19.5 14h.01"/></>,
  download: <><path d="M12 4v11M7.5 11 12 15.5 16.5 11"/><path d="M4.5 19.5h15"/></>,
  link: <><path d="M10.5 13.5a4.2 4.2 0 0 0 6 0l2.8-2.8a4.24 4.24 0 1 0-6-6L12 6"/><path d="M13.5 10.5a4.2 4.2 0 0 0-6 0L4.7 13.3a4.24 4.24 0 1 0 6 6L12 18"/></>,
  leaf: <><path d="M5 19C5 11 10.5 5.5 19.5 4.8 19 13.5 14 19 7 19Z"/><path d="M5 19c1.5-4.5 4.5-8 8.5-10"/></>,
  brain: <><path d="M9.5 4.5A3.5 3.5 0 0 0 6 8a4 4 0 0 0-1.5 7.6A3.8 3.8 0 0 0 9.5 19Z"/><path d="M14.5 4.5A3.5 3.5 0 0 1 18 8a4 4 0 0 1 1.5 7.6 3.8 3.8 0 0 1-5 3.4Z"/><path d="M12 4.5v15"/></>,
  tent: <><path d="M12 4.5 21 19.5H3Z"/><path d="M12 12.5 16.5 19.5h-9Z"/></>,
  sigma: <><path d="M17.5 5.5H8l6 6.5-6 6.5h9.5"/></>,
  menu: <><path d="M4.5 7h15M4.5 12h15M4.5 17h15"/></>,
  arrow: <><path d="M19 12H6M11 6.5 5.5 12l5.5 5.5"/></>,
  restart: <><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.2 3.8v4.4h4.4"/></>,
};

export type DemoIconName = keyof typeof PATHS;

export default function DemoIcon({
  name,
  size = 22,
  className,
}: {
  name: DemoIconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name] ?? PATHS.spark}
    </svg>
  );
}
