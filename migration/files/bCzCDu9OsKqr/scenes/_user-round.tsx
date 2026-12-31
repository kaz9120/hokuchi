import type { CSSProperties } from 'react'

/** 人型。Lucide の UserRound (ISC License) */
export const UserRound = ({ size = 24, strokeWidth = 2, color = 'currentColor', style }: { size?: number; strokeWidth?: number; color?: string; style?: CSSProperties }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
    <circle cx="12" cy="8" r="5" />
    <path d="M20 21a8 8 0 0 0-16 0" />
  </svg>
)
