import React, { memo } from 'react';
import { motion } from 'framer-motion';
import type { AnimationStyle } from '../types/settings';

interface WordProps {
  text: string;
  isActive: boolean;
  isPast: boolean;
  animationStyle?: AnimationStyle;
  activeColor?: string;
  inactiveColor?: string;
  accentColor?: string;
  textGlow?: boolean;
  fontWeight?: number;
  isPaused?: boolean;
}

function getWordAnimation(
  isActive: boolean,
  isPast: boolean,
  style: AnimationStyle,
  activeColor: string,
  inactiveColor: string,
  accentColor: string,
  textGlow: boolean,
) {
  const baseOpacity = isActive ? 1 : isPast ? 0.55 : 0.92;
  const color = isActive ? activeColor : inactiveColor;
  const glow =
    isActive && textGlow
      ? `0 0 16px ${accentColor}59`
      : '0 0 0px rgba(0,0,0,0)';
  const breatheMargin = isActive ? 6 : 0;

  switch (style) {
    case 'none':
      return {
        animate: { scale: 1, y: 0, marginLeft: 0, marginRight: 0, opacity: baseOpacity, color, textShadow: glow },
        transition: { duration: 0 },
      };

    case 'smooth_fade':
      return {
        animate: { scale: 1, y: 0, marginLeft: 0, marginRight: 0, opacity: isActive ? 1 : isPast ? 0.48 : 0.85, color, textShadow: glow },
        transition: { duration: 0.25, ease: 'easeOut' as const },
      };

    case 'scale_highlight':
      return {
        animate: { scale: isActive ? 1.09 : 1, y: 0, marginLeft: breatheMargin, marginRight: breatheMargin, opacity: baseOpacity, color, textShadow: glow },
        transition: { duration: 0.16, ease: 'easeOut' as const },
      };

    case 'slide':
      return {
        animate: { scale: isActive ? 1.05 : 1, y: isActive ? -3 : 0, marginLeft: isActive ? 4 : 0, marginRight: isActive ? 4 : 0, opacity: baseOpacity, color, textShadow: glow },
        transition: { duration: 0.18, ease: 'easeOut' as const },
      };

    case 'bounce':
      return {
        animate: { scale: isActive ? 1.1 : 1, y: isActive ? -4 : 0, marginLeft: breatheMargin, marginRight: breatheMargin, opacity: baseOpacity, color, textShadow: glow },
        transition: { type: 'spring' as const, stiffness: 460, damping: 24 },
      };

    case 'minimal':
      return {
        animate: { scale: 1, y: 0, marginLeft: 0, marginRight: 0, opacity: isActive ? 1 : 0.65, color, textShadow: '0 0 0px rgba(0,0,0,0)' },
        transition: { duration: 0.12, ease: 'linear' as const },
      };

    case 'karaoke_glow':
    default:
      return {
        animate: {
          scale: isActive ? 1.09 : 1,
          y: 0,
          marginLeft: breatheMargin,
          marginRight: breatheMargin,
          opacity: baseOpacity,
          color,
          textShadow: glow,
        },
        transition: { duration: 0.18, ease: 'easeOut' as const },
      };
  }
}

/**
 * Individual word component with configurable Framer Motion animation styles.
 * Memoized to prevent unnecessary re-renders when other words remain unchanged.
 */
const Word: React.FC<WordProps> = memo(
  ({
    text,
    isActive,
    isPast,
    animationStyle = 'karaoke_glow',
    activeColor = '#ffffff',
    inactiveColor = '#9898b0',
    accentColor = '#8b7cf8',
    textGlow = true,
    fontWeight = 600,
    isPaused = false,
  }) => {
    const { animate, transition } = getWordAnimation(
      isActive,
      isPast,
      isPaused && animationStyle === 'bounce' ? 'scale_highlight' : animationStyle,
      activeColor,
      inactiveColor,
      accentColor,
      textGlow,
    );

    return (
      <motion.span
        className={`lyra-word ${isActive ? 'lyra-word--active' : ''}`}
        animate={animate}
        transition={transition}
        style={{
          display: 'inline-block',
          position: 'relative',
          fontWeight: isActive ? Math.min(900, fontWeight + 200) : fontWeight,
          ['--lyra-accent' as string]: accentColor,
        }}
      >
        {text}
      </motion.span>
    );
  },
);

Word.displayName = 'Word';

export default Word;
