/**
 * أيقونات وشعار ومستكشف الديمو v10 منقولين حرفيًا من المرجع
 * (icon/logoMark/logoLock/explorer في index.html) — نفس مسارات SVG
 * ونفس الألوان والتدرجات، بدل أيقونات Lucide المختلفة بصريًا.
 */
export type DemoIconName =

  | "home"
  | "target"
  | "book"
  | "wallet"
  | "crown"
  | "flag"
  | "bolt"
  | "database"
  | "spark"
  | "calendar"
  | "clock"
  | "clipboard"
  | "grad"
  | "users"
  | "layers"
  | "pen"
  | "chart"
  | "bars"
  | "gear"
  | "search"
  | "bell"
  | "help"
  | "flame"
  | "plus"
  | "check"
  | "x"
  | "mail"
  | "shield"
  | "heart"
  | "atom"
  | "flask"
  | "dna"
  | "landmark"
  | "globe"
  | "play"
  | "sliders"
  | "trophy"
  | "bot"
  | "refresh"
  | "doc"
  | "upload"
  | "star"
  | "map"
  | "pin"
  | "lock"
  | "eye"
  | "send"
  | "qr"
  | "download"
  | "link"
  | "leaf"
  | "brain"
  | "tent"
  | "sigma"
  | "menu"
  | "arrow"
  | "restart";

const PATHS: Record<DemoIconName, string> = {
  home: "<path d=\"M4 11.5 12 4l8 7.5\"/><path d=\"M6.5 9.5V20h11V9.5\"/><path d=\"M10 20v-5h4v5\"/>",
  target: "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.8\"/><circle cx=\"12\" cy=\"12\" r=\"1.3\" fill=\"currentColor\" stroke=\"none\"/>",
  book: "<path d=\"M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.7A1.7 1.7 0 0 0 5 19.7Z\"/><path d=\"M5 18.5V4.5\"/><path d=\"M9 7.5h6\"/>",
  wallet: "<rect x=\"3.5\" y=\"6\" width=\"17\" height=\"13\" rx=\"3\"/><path d=\"M3.5 10h17\"/><circle cx=\"16.8\" cy=\"14.8\" r=\"1.2\" fill=\"currentColor\" stroke=\"none\"/>",
  crown: "<path d=\"M4 17.5 5.6 8l4.6 3.6L12 6l1.8 5.6L18.4 8 20 17.5Z\"/><path d=\"M5 20.5h14\"/>",
  flag: "<path d=\"M6 21V4\"/><path d=\"M6 5c3-1.8 5 1.6 8 .2 2.2-1 4-.6 4-.6v7.4s-1.8-.4-4 .6c-3 1.4-5-2-8-.2\"/>",
  bolt: "<path d=\"M13 2.8 5.2 13.2H11L9.8 21.2 18.8 10H13Z\"/>",
  database: "<ellipse cx=\"12\" cy=\"5.5\" rx=\"7.5\" ry=\"2.8\"/><path d=\"M4.5 5.5v13c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8v-13\"/><path d=\"M4.5 12c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8\"/>",
  spark: "<path d=\"M12 3.5 13.8 9 19.5 10.5 13.8 12 12 17.5 10.2 12 4.5 10.5 10.2 9Z\"/><path d=\"M18.8 15.8l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7Z\"/>",
  calendar: "<rect x=\"4\" y=\"5.5\" width=\"16\" height=\"15\" rx=\"2.5\"/><path d=\"M4 10h16M8.5 3.5v4M15.5 3.5v4\"/><path d=\"m9.5 15.5 2 2 3.5-4\"/>",
  clock: "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 7.5V12l3.2 2\"/>",
  clipboard: "<rect x=\"6\" y=\"4.5\" width=\"12\" height=\"16.5\" rx=\"2.5\"/><path d=\"M9.5 4.5a2.5 2.5 0 0 1 5 0\"/><path d=\"m9.3 14.5 2 2 3.6-4.2\"/>",
  grad: "<path d=\"M2.8 9.3 12 5l9.2 4.3L12 13.6Z\"/><path d=\"M6.5 11.3v4.6c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8v-4.6\"/><path d=\"M21.2 9.3v5.2\"/>",
  users: "<circle cx=\"9\" cy=\"8.5\" r=\"3.4\"/><path d=\"M3.5 19.5c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6\"/><circle cx=\"16.8\" cy=\"9.5\" r=\"2.7\"/><path d=\"M16.2 14.9c2.3.2 3.9 1.7 4.4 4.1\"/>",
  layers: "<path d=\"m12 3.8 8.5 4.4L12 12.6 3.5 8.2Z\"/><path d=\"m4.3 12.7 7.7 4 7.7-4\"/><path d=\"m4.3 16.7 7.7 4 7.7-4\"/>",
  pen: "<path d=\"M15.8 4.6a2.1 2.1 0 0 1 3 3L8.6 17.8 4.5 19l1.2-4.1Z\"/><path d=\"m13.8 6.6 3.6 3.6\"/>",
  chart: "<path d=\"M4 4v16h16\"/><path d=\"m7 15.5 4-4.5 3 2.5 4.5-5.5\"/><path d=\"M15.2 8h3.3v3.3\"/>",
  bars: "<path d=\"M5 20v-6M10 20V9M15 20v-9M20 20V5\"/>",
  gear: "<circle cx=\"12\" cy=\"12\" r=\"3.2\"/><path d=\"M12 3.5v2.6M12 17.9v2.6M3.5 12h2.6M17.9 12h2.6M6 6l1.8 1.8M16.2 16.2 18 18M18 6l-1.8 1.8M7.8 16.2 6 18\"/>",
  search: "<circle cx=\"11\" cy=\"11\" r=\"6.5\"/><path d=\"m20.5 20.5-4.8-4.8\"/>",
  bell: "<path d=\"M6 16.5v-5a6 6 0 0 1 12 0v5l1.6 3H4.4Z\"/><path d=\"M10 21a2.2 2.2 0 0 0 4 0\"/>",
  help: "<circle cx=\"12\" cy=\"12\" r=\"8.7\"/><path d=\"M9.6 9.4A2.6 2.6 0 1 1 12 12.6v1.2\"/><circle cx=\"12\" cy=\"16.9\" r=\"1.1\" fill=\"currentColor\" stroke=\"none\"/>",
  flame: "<path d=\"M12 3.2c.6 3.4-1.2 5-2.7 6.6C7.9 11.3 6.8 12.8 6.8 15a5.2 5.2 0 0 0 10.4 0c0-2-1-3.4-2-4.8-.3 1-1 1.8-2 2.2.4-3-.2-6.4-1.2-9.2Z\"/>",
  plus: "<path d=\"M12 5v14M5 12h14\"/>",
  check: "<path d=\"m4.5 12.8 5 5L19.5 7\"/>",
  x: "<path d=\"m6 6 12 12M18 6 6 18\"/>",
  mail: "<rect x=\"3.5\" y=\"5.5\" width=\"17\" height=\"13\" rx=\"2.5\"/><path d=\"m4.5 7.5 7.5 6 7.5-6\"/>",
  shield: "<path d=\"M12 3.5 5 6v5.5c0 4.6 3 7.6 7 9 4-1.4 7-4.4 7-9V6Z\"/><path d=\"m9 11.8 2.2 2.2 4-4.4\"/>",
  heart: "<path d=\"M12 20.3C6.4 16.6 3.8 13.4 3.8 10A4.4 4.4 0 0 1 12 7.2 4.4 4.4 0 0 1 20.2 10c0 3.4-2.6 6.6-8.2 10.3Z\"/>",
  atom: "<circle cx=\"12\" cy=\"12\" r=\"1.6\" fill=\"currentColor\" stroke=\"none\"/><ellipse cx=\"12\" cy=\"12\" rx=\"9\" ry=\"3.8\"/><ellipse cx=\"12\" cy=\"12\" rx=\"9\" ry=\"3.8\" transform=\"rotate(60 12 12)\"/><ellipse cx=\"12\" cy=\"12\" rx=\"9\" ry=\"3.8\" transform=\"rotate(120 12 12)\"/>",
  flask: "<path d=\"M10 3.5h4M10.8 3.5v5.2L5.6 18a2 2 0 0 0 1.8 3h9.2a2 2 0 0 0 1.8-3L13.2 8.7V3.5\"/><path d=\"M8 14.5h8\"/>",
  dna: "<path d=\"M8 3.5c0 5 8 5 8 8.5S8 16.5 8 20.5M16 3.5c0 5-8 5-8 8.5s8 4.5 8 8.5\"/><path d=\"M8.8 6.5h6.4M8.8 17.5h6.4M9.8 12h4.4\"/>",
  landmark: "<path d=\"m3.5 9.5 8.5-5 8.5 5\"/><path d=\"M5.5 9.5v8M10 9.5v8M14 9.5v8M18.5 9.5v8\"/><path d=\"M3.5 20.5h17M4 17.5h16\"/>",
  globe: "<circle cx=\"12\" cy=\"12\" r=\"8.7\"/><path d=\"M3.3 12h17.4M12 3.3c2.4 2.5 3.6 5.4 3.6 8.7s-1.2 6.2-3.6 8.7c-2.4-2.5-3.6-5.4-3.6-8.7s1.2-6.2 3.6-8.7Z\"/>",
  play: "<circle cx=\"12\" cy=\"12\" r=\"8.7\"/><path d=\"M10.2 8.7v6.6L15.6 12Z\" fill=\"currentColor\" stroke=\"none\"/>",
  sliders: "<path d=\"M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1\"/><circle cx=\"16\" cy=\"7\" r=\"2.2\"/><circle cx=\"10\" cy=\"12\" r=\"2.2\"/><circle cx=\"18\" cy=\"17\" r=\"2.2\"/>",
  trophy: "<path d=\"M7.5 4.5h9V10a4.5 4.5 0 0 1-9 0Z\"/><path d=\"M7.5 6H4.8a2.8 2.8 0 0 0 3 4.4M16.5 6h2.7a2.8 2.8 0 0 1-3 4.4\"/><path d=\"M12 14.5V18M8.5 20.5h7M10 18h4l.6 2.5H9.4Z\"/>",
  bot: "<rect x=\"5\" y=\"8.5\" width=\"14\" height=\"10.5\" rx=\"3\"/><path d=\"M12 8.5V5M12 5h.01\"/><circle cx=\"9.3\" cy=\"13.4\" r=\"1.15\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"14.7\" cy=\"13.4\" r=\"1.15\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M9.8 16.4h4.4\"/>",
  refresh: "<path d=\"M19.5 12a7.5 7.5 0 1 1-2.2-5.3\"/><path d=\"M19.8 3.8v4.4h-4.4\"/>",
  doc: "<path d=\"M7 3.5h6.5L18 8v12.5H7Z\"/><path d=\"M13.5 3.5V8H18\"/><path d=\"M9.8 13h5M9.8 16.5h5\"/>",
  upload: "<path d=\"M12 16V5M7.5 9.5 12 5l4.5 4.5\"/><path d=\"M4.5 19.5h15\"/>",
  star: "<path d=\"m12 4 2.3 4.9 5.3.7-3.9 3.7 1 5.3-4.7-2.6-4.7 2.6 1-5.3L4.4 9.6l5.3-.7Z\"/>",
  map: "<path d=\"m9 4.5-5 2v13l5-2 6 2 5-2v-13l-5 2Z\"/><path d=\"M9 4.5v13M15 6.5v13\"/>",
  pin: "<path d=\"M12 21s-6.5-5.4-6.5-10.4a6.5 6.5 0 0 1 13 0C18.5 15.6 12 21 12 21Z\"/><circle cx=\"12\" cy=\"10.4\" r=\"2.4\"/>",
  lock: "<rect x=\"5.5\" y=\"10.5\" width=\"13\" height=\"9.5\" rx=\"2.5\"/><path d=\"M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5\"/>",
  eye: "<path d=\"M3 12s3.4-5.5 9-5.5S21 12 21 12s-3.4 5.5-9 5.5S3 12 3 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  send: "<path d=\"M20.5 3.8 10.8 13.5M20.5 3.8 14.6 20.2l-3.8-6.7L4 9.7Z\"/>",
  qr: "<rect x=\"4\" y=\"4\" width=\"6.5\" height=\"6.5\" rx=\"1.5\"/><rect x=\"13.5\" y=\"4\" width=\"6.5\" height=\"6.5\" rx=\"1.5\"/><rect x=\"4\" y=\"13.5\" width=\"6.5\" height=\"6.5\" rx=\"1.5\"/><path d=\"M14 14h2.5v2.5H14zM18 18h2v2h-2zM14 19.5h.01M19.5 14h.01\"/>",
  download: "<path d=\"M12 4v11M7.5 11 12 15.5 16.5 11\"/><path d=\"M4.5 19.5h15\"/>",
  link: "<path d=\"M10.5 13.5a4.2 4.2 0 0 0 6 0l2.8-2.8a4.24 4.24 0 1 0-6-6L12 6\"/><path d=\"M13.5 10.5a4.2 4.2 0 0 0-6 0L4.7 13.3a4.24 4.24 0 1 0 6 6L12 18\"/>",
  leaf: "<path d=\"M5 19C5 11 10.5 5.5 19.5 4.8 19 13.5 14 19 7 19Z\"/><path d=\"M5 19c1.5-4.5 4.5-8 8.5-10\"/>",
  brain: "<path d=\"M9.5 4.5A3.5 3.5 0 0 0 6 8a4 4 0 0 0-1.5 7.6A3.8 3.8 0 0 0 9.5 19Z\"/><path d=\"M14.5 4.5A3.5 3.5 0 0 1 18 8a4 4 0 0 1 1.5 7.6 3.8 3.8 0 0 1-5 3.4Z\"/><path d=\"M12 4.5v15\"/>",
  tent: "<path d=\"M12 4.5 21 19.5H3Z\"/><path d=\"M12 12.5 16.5 19.5h-9Z\"/>",
  sigma: "<path d=\"M17.5 5.5H8l6 6.5-6 6.5h9.5\"/>",
  menu: "<path d=\"M4.5 7h15M4.5 12h15M4.5 17h15\"/>",
  arrow: "<path d=\"M19 12H6M11 6.5 5.5 12l5.5 5.5\"/>",
  restart: "<path d=\"M4.5 12a7.5 7.5 0 1 0 2.2-5.3\"/><path d=\"M4.2 3.8v4.4h4.4\"/>",
};

export default function DemoIcon({ name }: { name: DemoIconName }) {
  return (
    <svg
      className="ic-svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[name] ?? PATHS.spark }}
    />
  );
}

/** logoMark(46) من الديمو حرفيًا. */
export function DemoLogoMark({ size = 46 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="lgm-student" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2f7bff" />
          <stop offset=".55" stopColor="#1457e6" />
          <stop offset="1" stopColor="#0bb39a" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="58" height="58" rx="16" fill="url(#lgm-student)" />
      <path d="M20 46V19l24 27V19" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="47" cy="15" r="4.5" fill="#f2a93b" />
    </svg>
  );
}

/** logoLock(false) من الديمو حرفيًا. */
export function DemoLogoLock() {
  return (
    <span className="logo-lock">
      <DemoLogoMark size={46} />
      <span className="lt">
        <b>نظملي</b>
        <span>NAZEMLY OS</span>
      </span>
    </span>
  );
}

/** explorer(420) من الديمو حرفيًا — نفس المسارات والألوان. */
export function DemoExplorer({ width = 420 }: { width?: number }) {
  return (
    <svg width={width} viewBox="0 0 360 268" role="img" aria-label="مستكشف نظملي يحمل خريطة رحلة التعلم">
      <defs><linearGradient id="exb-student" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#14c8ab"/><stop offset=".5" stopColor="#1457e6"/><stop offset="1" stopColor="#7b5cff"/></linearGradient><linearGradient id="exm-student" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fdf6df"/><stop offset=".5" stopColor="#e6f4e4"/><stop offset="1" stopColor="#d9ecfb"/></linearGradient></defs><path d="M14 196 C70 150 40 96 104 82 C160 70 176 118 238 96 C282 80 300 52 344 44" fill="none" stroke="#9db9ea" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 13"/><path d="M22 228 C96 196 150 232 224 204 C278 184 316 196 348 178" fill="none" stroke="#c9b8fb" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 13"/><g fill="#7b5cff"><path d="M66 44l2.4 6.6L75 53l-6.6 2.4L66 62l-2.4-6.6L57 53l6.6-2.4Z"/><path d="M316 118l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8Z" fill="#0bb39a"/><circle cx="292" cy="40" r="4" fill="#f2a93b"/><circle cx="42" cy="120" r="3.4" fill="#1457e6"/></g><g stroke="#0a9a7d" strokeWidth="4" strokeLinecap="round" fill="none"><path d="M52 196c0-22-4-34-16-46"/><path d="M58 196c2-24 10-38 24-48"/><path d="M55 196c0-18 1-30 0-44"/></g><g fill="#12b58f"><ellipse cx="34" cy="146" rx="13" ry="7" transform="rotate(-38 34 146)"/><ellipse cx="84" cy="144" rx="13" ry="7" transform="rotate(34 84 144)"/><ellipse cx="55" cy="140" rx="8" ry="14"/></g><path d="M38 196h40l-5 22H43Z" fill="#0d9db8"/><rect x="30" y="222" width="76" height="13" rx="4" fill="#1457e6"/><rect x="38" y="236" width="64" height="12" rx="4" fill="#7b5cff"/><rect x="34" y="222" width="10" height="13" fill="#0bb39a"/><path d="M118 238c-8-52 2-104 34-128 24-18 58-16 78 4 22 22 26 74 16 124Z" fill="url(#exb-student)"/><ellipse cx="182" cy="196" rx="40" ry="46" fill="#eef4ff" opacity=".92"/><path d="M128 108c2-30 26-50 54-50s52 20 54 50c1 26-20 44-54 44s-55-18-54-44Z" fill="#fff"/><path d="M124 96c4-30 28-48 58-48 24 0 44 12 52 32-18-8-38-12-58-11-20 1-38 10-52 27Z" fill="#eef4ff"/><path d="M120 100c16-24 40-34 66-32 20 1 36 9 46 20l-8 8c-28-14-66-13-96 10Z" fill="#1457e6"/><circle cx="164" cy="112" r="5.4" fill="#0a1e46"/><circle cx="202" cy="112" r="5.4" fill="#0a1e46"/><circle cx="166" cy="110" r="1.8" fill="#fff"/><circle cx="204" cy="110" r="1.8" fill="#fff"/><path d="M174 126c5 5 13 5 18 0" fill="none" stroke="#0a1e46" strokeWidth="3.6" strokeLinecap="round"/><circle cx="148" cy="124" r="6" fill="#ffd9e2"/><circle cx="218" cy="124" r="6" fill="#ffd9e2"/><g><path d="M168 150l42-13v66l-42 13Z" fill="url(#exm-student)" stroke="#c8d9ef" strokeWidth="2"/><path d="M210 137l44 12v66l-44-12Z" fill="#eaf6ef" stroke="#c8d9ef" strokeWidth="2"/><path d="M254 149l40-12v66l-40 12Z" fill="url(#exm-student)" stroke="#c8d9ef" strokeWidth="2"/><path d="M180 196c14-4 12-18 26-20 15-2 16 12 30 10 13-2 14-16 28-20" fill="none" stroke="#7b5cff" strokeWidth="3.4" strokeLinecap="round" strokeDasharray="1 8"/><path d="M182 168c10 6 22 2 28-4M226 196c10-8 24-6 32 2" fill="none" stroke="#8fd0b8" strokeWidth="3" strokeLinecap="round"/><path d="M272 138c-7 0-11 5-11 10 0 8 11 16 11 16s11-8 11-16c0-5-4-10-11-10Z" fill="#7b5cff"/><circle cx="272" cy="148" r="4" fill="#fff"/></g><path d="M132 178c14 12 28 18 42 20" fill="none" stroke="#0d43b8" strokeWidth="17" strokeLinecap="round"/><circle cx="178" cy="199" r="10" fill="#fff"/><g transform="rotate(38 322 226)"><rect x="316" y="196" width="11" height="44" rx="3" fill="#1457e6"/><path d="M316 240h11l-5.5 13Z" fill="#f2c894"/><path d="M319.5 248h4l-2 5Z" fill="#0a1e46"/></g>
    </svg>
  );
}
