import type { ReactNode } from "react";

const paths: Record<string, ReactNode> = {
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20.2 20.2-3.6-3.6" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  "chevron-right": <path d="m9 5.5 6.5 6.5L9 18.5" />,
  "chevron-down": <path d="m5.5 9 6.5 6.5L18.5 9" />,
  "chevron-left": <path d="M14.5 5.5 8 12l6.5 6.5" />,
  "chevron-up": <path d="M5.5 15 12 8.5 18.5 15" />,
  folder: (
    <path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h3.6l2 2h7.4a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
  ),
  layers: (
    <>
      <path d="m12 3.5 8.5 4.6-8.5 4.6-8.5-4.6z" />
      <path d="m3.5 12.6 8.5 4.6 8.5-4.6" />
      <path d="m3.5 16.9 8.5 4.6 8.5-4.6" />
    </>
  ),
  users: (
    <>
      <circle cx="9.2" cy="8" r="3.3" />
      <path d="M2.8 20c0-3.2 2.9-5.2 6.4-5.2s6.4 2 6.4 5.2" />
      <path d="M16.2 5.2a3.4 3.4 0 0 1 0 6" />
      <path d="M18.3 14.9c1.8.7 2.9 2.4 2.9 5.1" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.2" r="3.5" />
      <path d="M5 20c0-3.4 3.1-5.6 7-5.6s7 2.2 7 5.6" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9.5 4.2h5" />
      <path d="M6.2 7l.9 11.6a2 2 0 0 0 2 1.9h5.8a2 2 0 0 0 2-1.9L17.8 7" />
      <path d="M10.2 11v5.5M13.8 11v5.5" />
    </>
  ),
  restore: (
    <>
      <path d="M3.6 5.4v5h5" />
      <path d="M3.9 10.4a8.2 8.2 0 1 1 2.5 6.2" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20h4.2L19 9.2a2.6 2.6 0 0 0-3.7-3.7L4.5 16.3z" />
      <path d="m14.6 6.1 3.7 3.7" />
    </>
  ),
  check: <path d="m5 12.8 4.4 4.4L19 7.2" />,
  "check-circle": (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path d="m8.4 12.2 2.5 2.5 4.8-5" />
    </>
  ),
  x: <path d="M6.2 6.2l11.6 11.6M17.8 6.2 6.2 17.8" />,
  "zoom-in": (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M11 8.2v5.6M8.2 11h5.6" />
      <path d="m20.2 20.2-3.6-3.6" />
    </>
  ),
  "zoom-out": (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M8.2 11h5.6" />
      <path d="m20.2 20.2-3.6-3.6" />
    </>
  ),
  maximize: (
    <>
      <path d="M4 9.2V4h5.2" />
      <path d="M20 14.8V20h-5.2" />
      <path d="M14.8 4H20v5.2" />
      <path d="M9.2 20H4v-5.2" />
    </>
  ),
  minimize: (
    <>
      <path d="M9.2 4v5.2H4" />
      <path d="M14.8 20v-5.2H20" />
      <path d="M20 9.2h-5.2V4" />
      <path d="M4 14.8h5.2V20" />
    </>
  ),
  "rotate-cw": (
    <>
      <path d="M20.4 5.4v5h-5" />
      <path d="M20.1 10.4a8.2 8.2 0 1 0-2.5 6.2" />
    </>
  ),
  "arrow-left": (
    <>
      <path d="M19.5 12h-15" />
      <path d="m10.5 6-6 6 6 6" />
    </>
  ),
  "arrow-right": (
    <>
      <path d="M4.5 12h15" />
      <path d="m13.5 6 6 6-6 6" />
    </>
  ),
  "file-text": (
    <>
      <path d="M13.6 3.2H7a2 2 0 0 0-2 2v13.6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.6z" />
      <path d="M13.6 3.2v5.4H19" />
      <path d="M8.8 13h6.4M8.8 16.6h4.2" />
    </>
  ),
  image: (
    <>
      <rect x="3.4" y="4.4" width="17.2" height="15.2" rx="2.2" />
      <circle cx="8.8" cy="9.6" r="1.5" />
      <path d="m4.4 17.2 4.8-4.8 3.9 3.9 2.9-2.9 3.9 3.9" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M12 2.6v2.6M12 18.8v2.6M4.4 4.4l1.9 1.9M17.7 17.7l1.9 1.9M2.6 12h2.6M18.8 12h2.6M4.4 19.6l1.9-1.9M17.7 6.3l1.9-1.9" />
    </>
  ),
  "log-out": (
    <>
      <path d="M15.2 3.4h3.4a2 2 0 0 1 2 2v13.2a2 2 0 0 1-2 2h-3.4" />
      <path d="m10.2 16.6 5-4.6-5-4.6" />
      <path d="M15.2 12H3.6" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  alert: (
    <>
      <path d="M12 3.8 2.7 20h18.6z" />
      <path d="M12 9.6v4.6" />
      <circle cx="12" cy="17.2" r="0.85" fill="currentColor" stroke="none" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <path d="M12 11.2v5" />
      <circle cx="12" cy="8" r="0.85" fill="currentColor" stroke="none" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16.4V4.2" />
      <path d="m7.2 9 4.8-4.8L16.8 9" />
      <path d="M4 15.8v3.2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.2" />
    </>
  ),
  download: (
    <>
      <path d="M12 4.2v12.2" />
      <path d="m7.2 11.6 4.8 4.8 4.8-4.8" />
      <path d="M4 20h16" />
    </>
  ),
  printer: (
    <>
      <path d="M6.5 8.4V4.2h11v4.2" />
      <path d="M6.5 17H4.8A1.8 1.8 0 0 1 3 15.2v-4.4a1.8 1.8 0 0 1 1.8-1.8h14.4a1.8 1.8 0 0 1 1.8 1.8v4.4a1.8 1.8 0 0 1-1.8 1.8H17.5" />
      <rect x="6.5" y="13" width="11" height="7" rx="1" />
      <path d="M17.4 11.4h.01" />
    </>
  ),
  grip: (
    <>
      <circle cx="9" cy="6.4" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6.4" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="17.6" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="17.6" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  book: (
    <>
      <path d="M4.2 5.4A2 2 0 0 1 6.2 3.4h13.6v17.2H6.2a2 2 0 0 1-2-2z" />
      <path d="M8.4 3.4v17.2" />
    </>
  ),
  sparkles: (
    <>
      <path d="m12 3.4 1.7 4.1 4.1 1.7-4.1 1.7L12 15l-1.7-4.1L6.2 9.2l4.1-1.7z" />
      <path d="m18.4 14.6.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" />
    </>
  ),
  filter: <path d="M4 6.5h16M7 12h10M10 17.5h4" />,
  archive: (
    <>
      <rect x="3.4" y="4.4" width="17.2" height="4.4" rx="1.2" />
      <path d="M5.2 8.8v9.4a1.8 1.8 0 0 0 1.8 1.8h10a1.8 1.8 0 0 0 1.8-1.8V8.8" />
      <path d="M9.6 12.6h4.8" />
    </>
  ),
  eye: (
    <>
      <path d="M2.4 12S5.9 5.8 12 5.8 21.6 12 21.6 12 18.1 18.2 12 18.2 2.4 12 2.4 12Z" />
      <circle cx="12" cy="12" r="2.9" />
    </>
  ),
  "file-plus": (
    <>
      <path d="M13.6 3.2H7a2 2 0 0 0-2 2v13.6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8.2z" />
      <path d="M13.6 3.2v5.4H19" />
      <path d="M12 12.4v5M9.5 14.9h5" />
    </>
  ),
  chart: (
    <>
      <path d="M4 4v16h16" />
      <path d="M8 17v-4.2M12 17V8.4M16 17v-6.6M20 17v-2.4" />
    </>
  ),
};

export type IconName = keyof typeof paths;

export function Icon({
  name,
  className = "h-4 w-4",
  strokeWidth = 1.7,
}: {
  name: IconName;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
