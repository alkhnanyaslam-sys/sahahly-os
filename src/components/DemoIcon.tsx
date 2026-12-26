"use client";

import { useId } from "react";
import { BRAND_TOKENS } from "@/config/palette";

/**
 * المصدر الوحيد لأيقونات وشعار ومستكشف نظملي (الديمو المعتمد v10):
 * نفس مسارات SVG ونفس الألوان والتدرجات حرفيًا، بدل أيقونات Lucide
 * والنسخ المكررة اللي كانت في الطالب والخارجي والمصادقة.
 * أي أيقونة جديدة تتضاف هنا بنفس لغة الخط (stroke 1.8)، مش من مكتبة.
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
  | "restart"
  | "alert"
  | "check-circle"
  | "x-circle"
  | "chevron-left"
  | "chevron-right"
  | "trash"
  | "printer"
  | "copy"
  | "share"
  | "paperclip"
  | "image"
  | "external"
  | "logout"
  | "sun"
  | "moon"
  | "contrast"
  | "type"
  | "accessibility"
  | "pause"
  | "volume"
  | "volume-x"
  | "rotate"
  | "skip"
  | "card"
  | "ticket"
  | "activity"
  | "wrench"
  | "calendar-plus"
  | "quote"
  | "info"
  | "message"
  | "history"
  | "route"
  | "gift"
  | "upload-cloud"
  | "arrow-right"
  | "user"
  | "login"
  | "laptop"
  | "phone";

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
  alert: "<path d=\"M12 4 21 19.5H3Z\"/><path d=\"M12 10v4.2\"/><circle cx=\"12\" cy=\"17\" r=\"1.1\" fill=\"currentColor\" stroke=\"none\"/>",
  "check-circle": "<circle cx=\"12\" cy=\"12\" r=\"8.7\"/><path d=\"m8.2 12.4 2.7 2.7 5-5.4\"/>",
  "x-circle": "<circle cx=\"12\" cy=\"12\" r=\"8.7\"/><path d=\"m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6\"/>",
  "chevron-left": "<path d=\"m14.5 5.5-6.5 6.5 6.5 6.5\"/>",
  "chevron-right": "<path d=\"m9.5 5.5 6.5 6.5-6.5 6.5\"/>",
  trash: "<path d=\"M4.5 6.5h15M9.5 6V4.5h5V6M6.5 6.5l.8 13h9.4l.8-13\"/><path d=\"M10 10.5v5M14 10.5v5\"/>",
  printer: "<path d=\"M7 8V4h10v4\"/><rect x=\"4\" y=\"8\" width=\"16\" height=\"8\" rx=\"2\"/><path d=\"M7 13.5h10V20H7Z\"/>",
  copy: "<rect x=\"9\" y=\"9\" width=\"11\" height=\"11\" rx=\"2.5\"/><path d=\"M5.5 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5\"/>",
  share: "<circle cx=\"6\" cy=\"12\" r=\"2.6\"/><circle cx=\"17.5\" cy=\"5.5\" r=\"2.6\"/><circle cx=\"17.5\" cy=\"18.5\" r=\"2.6\"/><path d=\"m8.3 10.8 6.9-4M8.3 13.2l6.9 4\"/>",
  paperclip: "<path d=\"m20 12.5-8.2 8.2a5 5 0 0 1-7-7L13 5.5a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.7 1.7 0 0 1-2.4-2.4l7-7\"/>",
  image: "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"14\" rx=\"2.5\"/><circle cx=\"9\" cy=\"10\" r=\"1.8\"/><path d=\"m5 17.5 4.5-4.5 3 3 3-3.5 3.5 5\"/>",
  external: "<path d=\"M14 4h6v6M20 4 11.5 12.5\"/><path d=\"M19 14v5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 19V7A1.5 1.5 0 0 1 5.5 5.5H10\"/>",
  logout: "<path d=\"M14 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H14\"/><path d=\"M10.5 12h10M17 8l3.5 4L17 16\"/>",
  sun: "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4\"/>",
  moon: "<path d=\"M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10Z\"/>",
  contrast: "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 3.5v17a8.5 8.5 0 0 0 0-17Z\" fill=\"currentColor\" stroke=\"none\"/>",
  type: "<path d=\"M5 6V4.5h14V6M12 4.5v15M9.5 19.5h5\"/>",
  accessibility: "<circle cx=\"12\" cy=\"5\" r=\"2\"/><path d=\"M4.5 9.5c5 1 10 1 15 0M12 10.5v4l-2.8 6M12 14.5l2.8 6\"/>",
  pause: "<path d=\"M9 5v14M15 5v14\"/>",
  volume: "<path d=\"M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z\"/><path d=\"M15.5 9.5a3.8 3.8 0 0 1 0 5M18 7a7 7 0 0 1 0 10\"/>",
  "volume-x": "<path d=\"M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z\"/><path d=\"m16 9.5 5 5M21 9.5l-5 5\"/>",
  rotate: "<path d=\"M4.5 12a7.5 7.5 0 1 0 2.2-5.3\"/><path d=\"M4.2 3.8v4.4h4.4\"/>",
  skip: "<path d=\"M6 5.5v13l8-6.5Z\"/><path d=\"M17.5 5.5v13\"/>",
  card: "<rect x=\"3\" y=\"5.5\" width=\"18\" height=\"13\" rx=\"2.5\"/><path d=\"M3 10h18M6.5 15h4\"/>",
  ticket: "<path d=\"M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2.5a2.5 2.5 0 0 0 0 5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.5a2.5 2.5 0 0 0 0-5Z\"/><path d=\"M14 6v2M14 11v2M14 16v2\"/>",
  activity: "<path d=\"M3.5 12h4l2.5-6 4 11 2.5-5h4\"/>",
  wrench: "<path d=\"M14.5 6.5a4 4 0 0 1 5.3-3.7l-2.9 2.9.6 2.4 2.4.6a4 4 0 0 1-5.2 4L7 20.4a2 2 0 0 1-2.8-2.8l7.7-7.7a4 4 0 0 1 2.6-3.4Z\"/>",
  "calendar-plus": "<rect x=\"4\" y=\"5.5\" width=\"16\" height=\"15\" rx=\"2.5\"/><path d=\"M4 10h16M8.5 3.5v4M15.5 3.5v4M12 13v5M9.5 15.5h5\"/>",
  quote: "<path d=\"M5 17c-1-4 .5-8 4-10l.8 1.4C7.6 10 6.8 11.4 6.7 13H9.5v6H5.6Zm9.5 0c-1-4 .5-8 4-10l.8 1.4c-2.2 1.6-3 3-3.1 4.6h2.8v6h-3.9Z\"/>",
  info: "<circle cx=\"12\" cy=\"12\" r=\"8.7\"/><path d=\"M12 11v5\"/><circle cx=\"12\" cy=\"8\" r=\"1.1\" fill=\"currentColor\" stroke=\"none\"/>",
  message: "<path d=\"M4.5 5.5h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4.5 3.5v-14.5a1 1 0 0 1 0-1Z\"/>",
  history: "<path d=\"M4.5 12a7.5 7.5 0 1 1 2.2 5.3\"/><path d=\"M4.2 20.2v-4.4h4.4M12 8v4.2l3 1.8\"/>",
  route: "<circle cx=\"6\" cy=\"19\" r=\"2.6\"/><circle cx=\"18\" cy=\"5\" r=\"2.6\"/><path d=\"M6 16.4V12a3 3 0 0 1 3-3h6a3 3 0 0 0 3-3\"/>",
  gift: "<rect x=\"4\" y=\"10\" width=\"16\" height=\"10\" rx=\"1.5\"/><path d=\"M3 6.5h18V10H3ZM12 6.5V20M12 6.5C9 6.5 7.5 5 7.8 3.6 8.1 2.2 10 2 11 3.2c.9 1.1 1 3.3 1 3.3Zm0 0c3 0 4.5-1.5 4.2-2.9C15.9 2.2 14 2 13 3.2c-.9 1.1-1 3.3-1 3.3Z\"/>",
  "upload-cloud": "<path d=\"M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 11a3.8 3.8 0 0 1-1 7.4\"/><path d=\"M12 12v8M8.8 16.8 12 13.6l3.2 3.2\"/>",
  "arrow-right": "<path d=\"M5 12h13M13 6.5 18.5 12 13 17.5\"/>",
  user: "<circle cx=\"12\" cy=\"8.5\" r=\"3.6\"/><path d=\"M5 20c.7-3.4 3.4-5.2 7-5.2s6.3 1.8 7 5.2\"/>",
  login: "<path d=\"M10 4h7.5A1.5 1.5 0 0 1 19 5.5v13a1.5 1.5 0 0 1-1.5 1.5H10\"/><path d=\"M13.5 12h-10M7 8 3.5 12 7 16\"/>",
  laptop: "<rect x=\"5\" y=\"5\" width=\"14\" height=\"10\" rx=\"1.8\"/><path d=\"M3 19h18l-1.6-3H4.6Z\"/>",
  phone: "<rect x=\"7.5\" y=\"3.5\" width=\"9\" height=\"17\" rx=\"2.2\"/><path d=\"M10.8 17.8h2.4\"/>",
};

export default function DemoIcon({
  name,
  size,
  className,
}: {
  name: DemoIconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={`ic-svg nz-ic${className ? ` ${className}` : ""}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...(size ? { width: size, height: size } : {})}
      dangerouslySetInnerHTML={{ __html: PATHS[name] ?? PATHS.spark }}
    />
  );
}

export { DemoIcon };

/** سبينر الديمو: قوس دوّار بنفس لغة الخط، بديل Loader2 في كل النطاق. */
export function DemoSpinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={`animate-spin${className ? ` ${className}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5" opacity=".9" />
      <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" opacity=".25" />
    </svg>
  );
}

/** logoMark الديمو حرفيًا: بلاطة متدرجة وحرف N أبيض ونقطة كهرمانية. */
export function DemoLogoMark({ size = 46, className }: { size?: number; className?: string }) {
  const gid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg
      {...(className ? { className } : { width: size, height: size })}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={BRAND_TOKENS.logoFrom} />
          <stop offset=".55" stopColor={BRAND_TOKENS.blue} />
          <stop offset="1" stopColor={BRAND_TOKENS.teal} />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="58" height="58" rx="16" fill={`url(#${gid})`} />
      <path d="M20 46V19l24 27V19" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="47" cy="15" r="4.5" fill={BRAND_TOKENS.amber} />
    </svg>
  );
}

/** logoLock الديمو حرفيًا: البلاطة + «نظملي / NAZEMLY OS» كهوية واحدة. */
export function DemoLogoLock({ dark = false }: { dark?: boolean }) {
  return (
    <span className={`logo-lock nz-logo-lock${dark ? " dark nz-dark" : ""}`}>
      <DemoLogoMark size={46} />
      <span className="lt nz-lt">
        <b>نظملي</b>
        <span dir="ltr" lang="en">NAZEMLY OS</span>
      </span>
    </span>
  );
}

/** explorer(w) حرفيًا من المرجع — نفس المسارات والألوان والترتيب. */
export function DemoExplorer({ width = 400 }: { width?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const exb = `exb${uid}`;
  const exm = `exm${uid}`;
  return (
    <svg
      width={width}
      viewBox="0 0 360 268"
      role="img"
      aria-label="مستكشف نظملي يحمل خريطة رحلة التعلم"
    >
      <defs>
        <linearGradient id={exb} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#14c8ab" />
          <stop offset=".5" stopColor="#1457e6" />
          <stop offset="1" stopColor="#7b5cff" />
        </linearGradient>
        <linearGradient id={exm} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fdf6df" />
          <stop offset=".5" stopColor="#e6f4e4" />
          <stop offset="1" stopColor="#d9ecfb" />
        </linearGradient>
      </defs>
      <path
        d="M14 196 C70 150 40 96 104 82 C160 70 176 118 238 96 C282 80 300 52 344 44"
        fill="none"
        stroke="#9db9ea"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="1 13"
      />
      <path
        d="M22 228 C96 196 150 232 224 204 C278 184 316 196 348 178"
        fill="none"
        stroke="#c9b8fb"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="1 13"
      />
      <g fill="#7b5cff">
        <path d="M66 44l2.4 6.6L75 53l-6.6 2.4L66 62l-2.4-6.6L57 53l6.6-2.4Z" />
        <path
          d="M316 118l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8Z"
          fill="#0bb39a"
        />
        <circle cx="292" cy="40" r="4" fill="#f2a93b" />
        <circle cx="42" cy="120" r="3.4" fill="#1457e6" />
      </g>
      {/* plant + books */}
      <g stroke="#0a9a7d" strokeWidth="4" strokeLinecap="round" fill="none">
        <path d="M52 196c0-22-4-34-16-46" />
        <path d="M58 196c2-24 10-38 24-48" />
        <path d="M55 196c0-18 1-30 0-44" />
      </g>
      <g fill="#12b58f">
        <ellipse cx="34" cy="146" rx="13" ry="7" transform="rotate(-38 34 146)" />
        <ellipse cx="84" cy="144" rx="13" ry="7" transform="rotate(34 84 144)" />
        <ellipse cx="55" cy="140" rx="8" ry="14" />
      </g>
      <path d="M38 196h40l-5 22H43Z" fill="#0d9db8" />
      <rect x="30" y="222" width="76" height="13" rx="4" fill="#1457e6" />
      <rect x="38" y="236" width="64" height="12" rx="4" fill="#7b5cff" />
      <rect x="34" y="222" width="10" height="13" fill="#0bb39a" />
      {/* body */}
      <path
        d="M118 238c-8-52 2-104 34-128 24-18 58-16 78 4 22 22 26 74 16 124Z"
        fill={`url(#${exb})`}
      />
      <ellipse cx="182" cy="196" rx="40" ry="46" fill="#eef4ff" opacity=".92" />
      {/* face */}
      <path
        d="M128 108c2-30 26-50 54-50s52 20 54 50c1 26-20 44-54 44s-55-18-54-44Z"
        fill="#fff"
      />
      <path
        d="M124 96c4-30 28-48 58-48 24 0 44 12 52 32-18-8-38-12-58-11-20 1-38 10-52 27Z"
        fill="#eef4ff"
      />
      <path
        d="M120 100c16-24 40-34 66-32 20 1 36 9 46 20l-8 8c-28-14-66-13-96 10Z"
        fill="#1457e6"
      />
      <circle cx="164" cy="112" r="5.4" fill="#0a1e46" />
      <circle cx="202" cy="112" r="5.4" fill="#0a1e46" />
      <circle cx="166" cy="110" r="1.8" fill="#fff" />
      <circle cx="204" cy="110" r="1.8" fill="#fff" />
      <path
        d="M174 126c5 5 13 5 18 0"
        fill="none"
        stroke="#0a1e46"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <circle cx="148" cy="124" r="6" fill="#ffd9e2" />
      <circle cx="218" cy="124" r="6" fill="#ffd9e2" />
      {/* map */}
      <g>
        <path
          d="M168 150l42-13v66l-42 13Z"
          fill={`url(#${exm})`}
          stroke="#c8d9ef"
          strokeWidth="2"
        />
        <path
          d="M210 137l44 12v66l-44-12Z"
          fill="#eaf6ef"
          stroke="#c8d9ef"
          strokeWidth="2"
        />
        <path
          d="M254 149l40-12v66l-40 12Z"
          fill={`url(#${exm})`}
          stroke="#c8d9ef"
          strokeWidth="2"
        />
        <path
          d="M180 196c14-4 12-18 26-20 15-2 16 12 30 10 13-2 14-16 28-20"
          fill="none"
          stroke="#7b5cff"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeDasharray="1 8"
        />
        <path
          d="M182 168c10 6 22 2 28-4M226 196c10-8 24-6 32 2"
          fill="none"
          stroke="#8fd0b8"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M272 138c-7 0-11 5-11 10 0 8 11 16 11 16s11-8 11-16c0-5-4-10-11-10Z"
          fill="#7b5cff"
        />
        <circle cx="272" cy="148" r="4" fill="#fff" />
      </g>
      {/* arm + pencil */}
      <path
        d="M132 178c14 12 28 18 42 20"
        fill="none"
        stroke="#0d43b8"
        strokeWidth="17"
        strokeLinecap="round"
      />
      <circle cx="178" cy="199" r="10" fill="#fff" />
      <g transform="rotate(38 322 226)">
        <rect x="316" y="196" width="11" height="44" rx="3" fill="#1457e6" />
        <path d="M316 240h11l-5.5 13Z" fill="#f2c894" />
        <path d="M319.5 248h4l-2 5Z" fill="#0a1e46" />
      </g>
    </svg>
  );
}


/** xBrandIcon(name) حرفيًا من المرجع (سوشيال الفوتر). */
const BRAND_ICONS: Record<string, React.ReactNode> = {
  whatsapp: (
    <>
      <circle cx="12" cy="12" r="10" fill="#25D366" />
      <path
        fill="#fff"
        d="M12 5.2a6.7 6.7 0 0 0-5.7 10.1L5.2 19l3.8-1A6.7 6.7 0 1 0 12 5.2Zm3.5 9.4c-.15.42-.87.8-1.2.83-.31.03-.7.14-2.35-.5-1.98-.78-3.24-2.8-3.34-2.93-.1-.13-.8-1.07-.8-2.04s.5-1.45.68-1.65c.18-.2.4-.25.53-.25h.38c.12 0 .28-.05.44.34l.63 1.54c.05.13.09.28.02.45l-.29.42-.3.34c-.1.1-.2.21-.09.41.12.2.53.87 1.14 1.41.78.7 1.44.92 1.65 1.02.2.1.32.09.44-.05l.62-.73c.13-.17.26-.14.44-.09l1.53.72c.18.09.3.13.35.21.04.07.04.42-.11.84Z"
      />
    </>
  ),
  facebook: (
    <>
      <circle cx="12" cy="12" r="10" fill="#1877F2" />
      <path
        fill="#fff"
        d="M13.4 21v-6.2h2.1l.3-2.4h-2.4V10.9c0-.7.2-1.18 1.2-1.18h1.28V7.57c-.22-.03-.98-.1-1.86-.1-1.84 0-3.1 1.12-3.1 3.19v1.74H8.8v2.4h2.12V21Z"
      />
    </>
  ),
  linkedin: (
    <>
      <rect x="2.5" y="2.5" width="19" height="19" rx="4" fill="#0A66C2" />
      <path
        fill="#fff"
        d="M7.1 9.6H4.7V19h2.4ZM5.9 8.4a1.45 1.45 0 1 0 0-2.9 1.45 1.45 0 0 0 0 2.9Zm4.2 1.2H7.8V19h2.3v-4.7c0-1.18.55-1.86 1.48-1.86.85 0 1.25.57 1.25 1.86V19h2.32v-5.05c0-2.5-1.33-3.66-3.11-3.66-1.43 0-2.08.79-2.44 1.35Z"
      />
    </>
  ),
  telegram: (
    <>
      <circle cx="12" cy="12" r="10" fill="#229ED9" />
      <path
        fill="#fff"
        d="m17.9 6.4-2.25 10.62c-.17.75-.62.93-1.26.58l-3.48-2.57-1.68 1.62c-.19.18-.34.34-.7.34l.25-3.57 6.5-5.87c.28-.25-.06-.39-.44-.14L7 11.1l-3.46-1.08c-.75-.24-.77-.75.16-1.12L17.22 4.7c.63-.23 1.18.14.68 1.7Z"
      />
    </>
  ),
  mail: (
    <>
      <rect x="2.8" y="5" width="18.4" height="14" rx="3" fill="#1457e6" />
      <path
        fill="none"
        stroke="#fff"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m4.6 7.4 7.4 5.7 7.4-5.7"
      />
    </>
  ),
};

export function DemoBrandIcon({ name }: { name: string }) {
  return (
    <svg className="nz-brand-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {BRAND_ICONS[name] ?? BRAND_ICONS.mail}
    </svg>
  );
}
