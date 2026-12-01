import React, { useEffect, useState } from 'react';

export interface AtmosphereBackdropProps {
  enabled: boolean;
  intensity: number;
  smoothTransition: boolean;
  artworkFallback: boolean;
  isDark?: boolean;
  variant?: 'fullscreen' | 'music';
}

const AtmosphereBackdrop: React.FC<AtmosphereBackdropProps> = ({
  enabled,
  intensity,
  smoothTransition,
  artworkFallback,
  isDark = false,
  variant = 'fullscreen',
}) => {
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [prevUrl, setPrevUrl] = useState<string | null>(null);
  const [activeStyle, setActiveStyle] = useState<string>('anime');
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setActiveUrl(null);
      setPrevUrl(null);
      return;
    }

    let cancelled = false;

    const applyState = (
      state: {
        enabled: boolean;
        style?: string;
        imageUrl: string;
        fallbackUrl: string;
        albumArtwork?: string;
      } | null,
    ) => {
      if (cancelled || !state || !state.enabled) {
        if (!cancelled) {
          setActiveUrl(null);
          setPrevUrl(null);
        }
        return;
      }
      if (state.style) {
        setActiveStyle(state.style);
      }

      const commitUrl = (url: string) => {
        if (cancelled) return;
        setActiveUrl((current) => {
          if (current === url) return current;
          if (current && smoothTransition) {
            setPrevUrl(current);
            setFading(true);
          }
          return url;
        });
      };

      // Data URIs load synchronously; remote photos preload off-screen with fallback
      if (state.imageUrl.startsWith('data:')) {
        commitUrl(state.imageUrl);
        return;
      }

      const img = new Image();
      img.onload = () => commitUrl(state.imageUrl);
      img.onerror = () => {
        if (artworkFallback && state.albumArtwork) {
          const artImg = new Image();
          artImg.onload = () => commitUrl(state.albumArtwork!);
          artImg.onerror = () => commitUrl(state.fallbackUrl);
          artImg.src = state.albumArtwork;
        } else {
          commitUrl(state.fallbackUrl);
        }
      };
      img.src = state.imageUrl;
    };

    void window.lyraAPI?.getAtmosphereState().then((s) => applyState(s));
    const unsub = window.lyraAPI?.onAtmosphereUpdate((s) => applyState(s));

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [enabled, smoothTransition, artworkFallback]);

  useEffect(() => {
    if (!fading) return;
    const t = setTimeout(() => {
      setPrevUrl(null);
      setFading(false);
    }, 900);
    return () => clearTimeout(t);
  }, [fading, activeUrl]);

  if (!enabled || !activeUrl) return null;

  const clampedIntensity = Math.max(0.15, Math.min(0.85, intensity));
  const layerOpacity = variant === 'music' ? clampedIntensity * 0.42 : clampedIntensity;
  const scrimBg =
    variant === 'music'
      ? 'rgba(250, 250, 251, 0.72)'
      : isDark
        ? 'rgba(10, 10, 14, 0.56)'
        : 'rgba(255, 255, 255, 0.68)';

  return (
    <div
      className={`lyra-atmosphere-root lyra-atmosphere--${variant} lyra-atmosphere--style-${activeStyle}`}
      aria-hidden="true"
    >
      {prevUrl && smoothTransition && (
        <div
          className="lyra-atmosphere-layer"
          style={{
            backgroundImage: `url("${prevUrl}")`,
            opacity: layerOpacity,
          }}
        />
      )}
      <div
        className={`lyra-atmosphere-layer ${smoothTransition ? 'is-smooth' : ''}`}
        style={{
          backgroundImage: `url("${activeUrl}")`,
          opacity: layerOpacity,
        }}
      />
      <div className="lyra-atmosphere-scrim" style={{ background: scrimBg }} />
    </div>
  );
};

export default AtmosphereBackdrop;
