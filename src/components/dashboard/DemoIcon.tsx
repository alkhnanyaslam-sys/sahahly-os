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
  /* أيقونات بلغة الديمو نفسها (stroke 1.8) للمفاهيم اللي كانت Lucide
     في أقسام المدرس الحقيقية أسفل أجسام الديمو — لا Lucide بعد اليوم. */
  loader: <><path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5"/><path d="M20.5 3.8v4.4h-4.4"/></>,
  message: <><path d="M20 5.5H4a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3.5L7 20.5l4.2-4H20a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1Z" transform="translate(-.5 -.5) scale(.96)"/><path d="M8 10h8M8 13.2h5"/></>,
  alert: <><path d="M12 4 21 19.5H3Z"/><path d="M12 10v4.2"/><circle cx="12" cy="17" r="1.1" fill="currentColor" stroke="none"/></>,
  checkCircle: <><circle cx="12" cy="12" r="8.7"/><path d="m8.3 12.4 2.6 2.6 5-5.4"/></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5.5 15h-1A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5v1"/></>,
  trash: <><path d="M4.5 6h15M9.5 6V4.2A1.2 1.2 0 0 1 10.7 3h2.6a1.2 1.2 0 0 1 1.2 1.2V6"/><path d="M6.2 6l.9 13a2 2 0 0 0 2 1.8h5.8a2 2 0 0 0 2-1.8l.9-13"/><path d="M10 10.5v6M14 10.5v6"/></>,
  printer: <><path d="M7 8V3.8h10V8"/><rect x="4" y="8" width="16" height="8" rx="2"/><path d="M7 13.5h10V20H7Z"/><circle cx="17.2" cy="11" r="1" fill="currentColor" stroke="none"/></>,
  user: <><circle cx="12" cy="8.2" r="3.8"/><path d="M4.8 20.2c.8-3.6 3.6-5.4 7.2-5.4s6.4 1.8 7.2 5.4"/></>,
  userPlus: <><circle cx="10" cy="8.2" r="3.6"/><path d="M3.5 20c.7-3.3 3.2-5 6.5-5 1.5 0 2.9.3 4 1"/><path d="M18.5 15v6M15.5 18h6"/></>,
  userX: <><circle cx="10" cy="8.2" r="3.6"/><path d="M3.5 20c.7-3.3 3.2-5 6.5-5 1.5 0 2.9.3 4 1"/><path d="m16 15.5 5 5M21 15.5l-5 5"/></>,
  listChecks: <><path d="m3.8 6.5 1.7 1.7 3-3.2M3.8 12.5l1.7 1.7 3-3.2M3.8 18.5l1.7 1.7 3-3.2"/><path d="M12 6.5h8.5M12 12.5h8.5M12 18.5h8.5"/></>,
  notebook: <><path d="M6 3.8h12.5A1.5 1.5 0 0 1 20 5.3v13.4a1.5 1.5 0 0 1-1.5 1.5H6Z"/><path d="M6 3.8v16.4M9.5 8.5h6M9.5 12h6"/><path d="m15.8 16.2 3-3 1.8 1.8-3 3-2.3.5Z"/></>,
  receipt: <><path d="M6 3.5h12V20l-2-1.4L14 20l-2-1.4L10 20l-2-1.4L6 20Z"/><path d="M9.3 8h5.4M9.3 11.5h5.4M9.3 15h3.4"/></>,
  percent: <><path d="M18.5 5.5 5.5 18.5"/><circle cx="7.5" cy="7.5" r="2.8"/><circle cx="16.5" cy="16.5" r="2.8"/></>,
  badgePercent: <><path d="M12 3.6 14 5l2.4-.4.9 2.3 2.3.9-.4 2.4 1.4 2-1.4 2 .4 2.4-2.3.9-.9 2.3L14 19l-2 1.4L10 19l-2.4.4-.9-2.3-2.3-.9.4-2.4-1.4-2 1.4-2-.4-2.4 2.3-.9.9-2.3L10 5Z"/><path d="m15 9-6 6"/><circle cx="9.6" cy="9.6" r="1.1"/><circle cx="14.4" cy="14.4" r="1.1"/></>,
  badgeCheck: <><path d="M12 3.6 14 5l2.4-.4.9 2.3 2.3.9-.4 2.4 1.4 2-1.4 2 .4 2.4-2.3.9-.9 2.3L14 19l-2 1.4L10 19l-2.4.4-.9-2.3-2.3-.9.4-2.4-1.4-2 1.4-2-.4-2.4 2.3-.9.9-2.3L10 5Z"/><path d="m8.8 12.3 2.3 2.3 4.2-4.6"/></>,
  coins: <><circle cx="9" cy="9" r="5.5"/><path d="M9 6.2v5.6M7.4 7.6h2.4a1.4 1.4 0 0 1 0 2.8H7.6a1.4 1.4 0 0 0 0 2.8h2.6"/><path d="M15.8 5.6a5.5 5.5 0 1 1-1.4 10.6"/></>,
  coin: <><circle cx="12" cy="12" r="8.7"/><path d="M12 6.8v10.4M9.6 9h3.6a1.8 1.8 0 0 1 0 3.6H9.8a1.8 1.8 0 0 0 0 3.6h3.8"/></>,
  banknote: <><rect x="3" y="6.5" width="18" height="11" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6.2 9.7h.01M17.8 14.3h.01"/></>,
  card: <><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M6.5 15h4"/></>,
  ticket: <><path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2.2a2.3 2.3 0 0 0 0 4.6V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.2a2.3 2.3 0 0 0 0-4.6Z"/><path d="M14 6v2M14 11v2M14 16v2"/></>,
  save: <><path d="M5 4.5h11L20 8.5v11H5Z"/><path d="M8 4.5v5h8v-5M8 20.5v-6h8v6"/></>,
  wrench: <><path d="M14.8 6.2a4.2 4.2 0 0 1 5.4-4L17.6 4.8l1.6 2.7 3-.6a4.2 4.2 0 0 1-5.6 4.4L8 20.2a2 2 0 0 1-2.8-2.8l8.9-8.6a4.2 4.2 0 0 1 .7-2.6Z"/></>,
  bellRing: <><path d="M6.5 16.5v-5a5.5 5.5 0 0 1 11 0v5l1.4 2.8H5.1Z"/><path d="M10.2 21a2 2 0 0 0 3.6 0M4 4.5a7 7 0 0 0-1 3M20 4.5a7 7 0 0 1 1 3"/></>,
  bellPlus: <><path d="M6 16.5v-5a6 6 0 0 1 9.8-4.6"/><path d="M6 16.5 4.4 19.5h11"/><path d="M10 21a2.2 2.2 0 0 0 3.8.8"/><path d="M18.5 3.8v5M16 6.3h5"/></>,
  moon: <><path d="M19.5 14.8A8.3 8.3 0 1 1 9.2 4.5a6.8 6.8 0 0 0 10.3 10.3Z"/></>,
  paperclip: <><path d="m19.5 12.3-7.8 7.8a4.6 4.6 0 0 1-6.5-6.5l7.6-7.6a3.1 3.1 0 0 1 4.4 4.4l-7.4 7.4a1.6 1.6 0 0 1-2.2-2.2l6.8-6.8"/></>,
  camera: <><path d="M4 8.5h3l1.8-2.7h6.4L17 8.5h3a1 1 0 0 1 1 1V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9.5a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.4"/></>,
  cameraOff: <><path d="m4 4 16 16"/><path d="M9.5 5.8h5.7L17 8.5h3a1 1 0 0 1 1 1V18a2 2 0 0 1-2 2H8.5M4 8.5h3l1.3-1.9M3 10v8a2 2 0 0 0 2 2h1"/><path d="M9.8 11.2a3.4 3.4 0 0 0 4.6 4.6"/></>,
  image: <><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="m5 17.5 4.5-4 3.2 2.8 2.8-2.3 3.5 3"/></>,
  minus: <><path d="M5 12h14"/></>,
  plusCircle: <><circle cx="12" cy="12" r="8.7"/><path d="M12 8.5v7M8.5 12h7"/></>,
  chevronL: <><path d="m14.5 5.5-6 6.5 6 6.5"/></>,
  chevronR: <><path d="m9.5 5.5 6 6.5-6 6.5"/></>,
  arrowR: <><path d="M5 12h13M13 6.5l5.5 5.5L13 17.5"/></>,
  external: <><path d="M14 4.5h5.5V10M19.3 4.7 11 13"/><path d="M19 14v5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 19V7A1.5 1.5 0 0 1 5.5 5.5H10"/></>,
  history: <><path d="M4.5 12a7.5 7.5 0 1 1 2.2 5.3"/><path d="M4.2 20.2v-4.4h4.4"/><path d="M12 8v4.2l3 1.8"/></>,
  logout: <><path d="M14 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h7"/><path d="M10.5 12h10M17 8l3.5 4L17 16"/></>,
  share: <><circle cx="6" cy="12" r="2.8"/><circle cx="17.5" cy="5.5" r="2.8"/><circle cx="17.5" cy="18.5" r="2.8"/><path d="m8.5 10.8 6.6-3.9M8.5 13.2l6.6 3.9"/></>,
  unlink: <><path d="m9 15 6-6"/><path d="M11 6.5 12.8 4.7a4.2 4.2 0 0 1 6 6L17 12.5M13 17.5l-1.8 1.8a4.2 4.2 0 0 1-6-6L7 11.5"/><path d="m4 4 2 2M18 18l2 2"/></>,
  skip: <><path d="M6 5.5v13l8-6.5Z"/><path d="M17.5 5.5v13"/></>,
  fileStack: <><path d="M8 4.5h8L19.5 8v11.5H8Z"/><path d="M16 4.5V8h3.5"/><path d="M5.5 7.5H4v12h11.5v-1.5"/></>,
  sheet: <><path d="M7 3.5h6.5L18 8v12.5H7Z"/><path d="M13.5 3.5V8H18"/><path d="M9.8 12.5h5M9.8 16h5M12.3 12.5V20"/></>,
  cursor: <><path d="M5 5.5v13M5 12h.01"/><rect x="8.5" y="5" width="12" height="14" rx="2.5"/><path d="M12 9.5v5M9.8 12h4.4"/></>,
  gift: <><rect x="4" y="10" width="16" height="4" rx="1"/><path d="M6 14v6.5h12V14M12 10v10.5"/><path d="M12 10a2.8 2.8 0 1 1 2.8-2.8c0 1.8-2.8 2.8-2.8 2.8Zm0 0a2.8 2.8 0 1 0-2.8-2.8C9.2 9 12 10 12 10Z"/></>,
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
  "aria-hidden"?: boolean | "true" | "false";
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
