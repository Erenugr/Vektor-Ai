import { cn } from "@/lib/utils";

interface VektorLogoProps {
  className?: string;
  size?: number;
}

export function VektorLogo({ className, size = 28 }: VektorLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="9"
        fill="url(#vektor-bg)"
        stroke="url(#vektor-stroke)"
        strokeWidth="1.5"
      />
      <path
        d="M9.5 11.5L18 26.5L26.5 11.5"
        stroke="url(#vektor-accent)"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.5 11.5L18 17.8L21.5 11.5"
        stroke="#E2E8F0"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.9"
      />
      <circle cx="18" cy="26.5" r="2.2" fill="#22C55E" />
      <defs>
        <linearGradient
          id="vektor-bg"
          x1="0"
          y1="0"
          x2="36"
          y2="36"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#172033" />
          <stop offset="1" stopColor="#0B1120" />
        </linearGradient>
        <linearGradient
          id="vektor-stroke"
          x1="0"
          y1="0"
          x2="36"
          y2="36"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#38BDF8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#22C55E" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient
          id="vektor-accent"
          x1="9.5"
          y1="11.5"
          x2="26.5"
          y2="26.5"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#38BDF8" />
          <stop offset="1" stopColor="#22C55E" />
        </linearGradient>
      </defs>
    </svg>
  );
}
