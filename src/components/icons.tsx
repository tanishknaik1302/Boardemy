/**
 * Icon set: 20 × 20 grid, 1.5 px strokes, square caps, drawn to read like
 * drafting symbols. Decorative by default (aria-hidden); pass a title to label.
 */
import type { ReactNode, SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number; title?: string };

function Icon({ size = 18, title, children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

export const IconDashboard = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="3" width="6" height="8" />
    <rect x="11" y="3" width="6" height="5" />
    <rect x="11" y="10" width="6" height="7" />
    <rect x="3" y="13" width="6" height="4" />
  </Icon>
);
export const IconCurriculum = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 4h12M4 8h9M4 12h12M4 16h7" />
    <path d="M2 4h.5M2 8h.5M2 12h.5M2 16h.5" />
  </Icon>
);
export const IconSkills = (p: IconProps) => (
  <Icon {...p}>
    <rect x="8" y="2.5" width="4" height="4" />
    <rect x="2.5" y="13.5" width="4" height="4" />
    <rect x="8" y="13.5" width="4" height="4" />
    <rect x="13.5" y="13.5" width="4" height="4" />
    <path d="M10 6.5v7M4.5 13.5V10h11v3.5" />
  </Icon>
);
export const IconPractice = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="6.5" />
    <circle cx="10" cy="10" r="2.5" />
    <path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3" />
  </Icon>
);
export const IconQuiz = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="3" width="14" height="14" />
    <path d="M6.5 10.5l2.2 2.2 4.8-5.2" />
  </Icon>
);
export const IconBookmark = ({ filled, ...p }: IconProps & { filled?: boolean }) => (
  <Icon {...p}>
    <path d="M5 2.5h10v15l-5-3.6-5 3.6z" fill={filled ? 'currentColor' : 'none'} />
  </Icon>
);
export const IconNotes = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 16l1-4 8.5-8.5 3 3L8 15z" />
    <path d="M11.5 5.5l3 3" />
  </Icon>
);
export const IconPortfolio = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2.5 6h15v10.5h-15z" />
    <path d="M7 6V3.5h6V6" />
    <path d="M2.5 10.5h15" />
  </Icon>
);
export const IconHistory = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="7" />
    <path d="M10 6v4.5l3 2" />
  </Icon>
);
export const IconSearch = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="8.5" cy="8.5" r="5" />
    <path d="M12.5 12.5l4.5 4.5" />
  </Icon>
);
export const IconSettings = (p: IconProps) => (
  <Icon {...p}>
    {/* eight-tooth gear */}
    <path
      d="M8.52 4.49L8.81 2.49L11.19 2.49L11.48 4.49A5.7 5.7 0 0 1 12.85 5.06L14.47 3.85L16.15 5.53L14.94 7.15A5.7 5.7 0 0 1 15.51 8.52L17.51 8.81L17.51 11.19L15.51 11.48A5.7 5.7 0 0 1 14.94 12.85L16.15 14.47L14.47 16.15L12.85 14.94A5.7 5.7 0 0 1 11.48 15.51L11.19 17.51L8.81 17.51L8.52 15.51A5.7 5.7 0 0 1 7.15 14.94L5.53 16.15L3.85 14.47L5.06 12.85A5.7 5.7 0 0 1 4.49 11.48L2.49 11.19L2.49 8.81L4.49 8.52A5.7 5.7 0 0 1 5.06 7.15L3.85 5.53L5.53 3.85L7.15 5.06A5.7 5.7 0 0 1 8.52 4.49z"
      strokeLinejoin="round"
    />
    <circle cx="10" cy="10" r="2.3" />
  </Icon>
);
export const IconAdmin = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 2.5l6 2.5v4.5c0 3.8-2.6 6.6-6 8-3.4-1.4-6-4.2-6-8V5z" />
    <path d="M7.5 10l1.8 1.8 3.4-3.6" />
  </Icon>
);
export const IconSignOut = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 3H3.5v14H8" />
    <path d="M12 6l4 4-4 4M16 10H7" />
  </Icon>
);
export const IconArrowRight = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3.5 10h12M11.5 6l4 4-4 4" />
  </Icon>
);
export const IconCheck = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 10.5l3.5 3.5L16 5.5" />
  </Icon>
);
export const IconLock = (p: IconProps) => (
  <Icon {...p}>
    <rect x="4" y="9" width="12" height="8.5" />
    <path d="M6.5 9V6.5a3.5 3.5 0 017 0V9" />
  </Icon>
);
export const IconExternal = (p: IconProps) => (
  <Icon {...p}>
    <path d="M11 3h6v6M17 3l-8 8" />
    <path d="M14 11.5V17H3V6h5.5" />
  </Icon>
);
export const IconHint = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 2.5a5 5 0 00-3 9v2.5h6v-2.5a5 5 0 00-3-9z" />
    <path d="M7.5 17h5" />
  </Icon>
);
export const IconDrawing = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2.5" y="3.5" width="15" height="13" />
    <path d="M2.5 13h15M12 13v3.5" />
    <path d="M5.5 10.5V6h5v4.5z" />
  </Icon>
);
export const IconPlus = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 4v12M4 10h12" />
  </Icon>
);
export const IconTrash = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3.5 5.5h13M8 5.5V3h4v2.5M5 5.5l1 11.5h8l1-11.5" />
  </Icon>
);
export const IconUpload = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 13V3.5M6 7.5l4-4 4 4M3.5 13v3.5h13V13" />
  </Icon>
);
export const IconMenu = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 5h14M3 10h14M3 15h14" />
  </Icon>
);
export const IconClose = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 4.5l11 11M15.5 4.5l-11 11" />
  </Icon>
);
export const IconChevron = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 4.5l5.5 5.5L7 15.5" />
  </Icon>
);
export const IconLesson = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 4.5h6a1.5 1.5 0 011.5 1.5V16a1.5 1.5 0 00-1.5-1.5H3zM17 4.5h-5a1.5 1.5 0 00-1.5 1.5V16a1.5 1.5 0 011.5-1.5h5z" />
  </Icon>
);
export const IconFlag = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 17.5V3M4.5 3.5h10l-2.5 3.5 2.5 3.5h-10" />
  </Icon>
);
export const IconSun = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="3.25" />
    <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
  </Icon>
);
export const IconMoon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M15.5 12.3A6 6 0 017.7 4.5a6 6 0 107.8 7.8z" />
  </Icon>
);
export const IconHelp = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="7.25" />
    <path d="M7.9 7.7a2.2 2.2 0 014.2.9c0 1.5-2.1 1.8-2.1 3.1M10 14.4v.1" />
  </Icon>
);
export const IconCompass = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="7.25" />
    <path d="M12.8 7.2l-1.6 4-4 1.6 1.6-4z" />
  </Icon>
);
