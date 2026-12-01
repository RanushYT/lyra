import { useEffect, useRef, useState } from 'react';
import type { PlaybackSourceId, PlaybackStatus } from '../services/playback/PlaybackSource';

export type VisualizerMode =
  | 'idle'
  | 'connecting'
  | 'element'
  | 'loopback'
  | 'unavailable';

export interface VisualizerTelemetry {
  mode: VisualizerMode;
  sampleRateHz: number | null;
  fftSize: number;
  binCount: number;
  errorReason: string | null;
}

/**
 * 14 perceptual frequency bands across a 256-bin FFT (fftSize = 512).
 * At 48 kHz, each bin is ~93.75 Hz:
 * - Bars 0..3: Bass (~90 Hz – 650 Hz)
 * - Bars 4..9: Mids / Vocals (~650 Hz – 4.5 kHz)
 * - Bars 10..13: Treble / Air (~4.5 kHz – 14 kHz)
 */
const FREQUENCY_BANDS: ReadonlyArray<readonly [number, number]> = [
  [1, 2],
  [2, 3],
  [3, 5],
  [5, 7],
  [7, 10],
  [10, 14],
  [14, 19],
  [19, 26],
  [26, 35],
  [35, 48],
  [48, 64],
  [64, 86],
  [86, 114],
  [114, 150],
];

const BAR_COUNT = FREQUENCY_BANDS.length;
const IDLE_HEIGHT_PCT = 14;
const MIN_HEIGHT_PCT = 10;
const MAX_HEIGHT_PCT = 96;
const FFT_SIZE = 512;

function isSameOriginMedia(el: HTMLMediaElement): boolean {
  const src = el.currentSrc || el.src;
  if (!src) return false;
  if (src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('file:')) {
    return true;
  }
  try {
    const parsed = new URL(src, window.location.href);
    return parsed.origin === window.location.origin || el.crossOrigin === 'anonymous';
  } catch {
    return false;
  }
}

function findActiveLocalMediaElement(): HTMLMediaElement | null {
  const elements = document.querySelectorAll<HTMLMediaElement>('audio, video');
  for (const el of elements) {
    if (!el.paused && !el.ended && el.readyState >= 2 && isSameOriginMedia(el)) {
      return el;
    }
  }
  return null;
}

export interface UseAudioVisualizerOptions {
  status: PlaybackStatus;
  sourceId: PlaybackSourceId;
  trackKey: string;
  barRefs: React.MutableRefObject<Array<HTMLSpanElement | null>>;
}

export function useAudioVisualizer({
  status,
  sourceId,
  trackKey,
  barRefs,
}: UseAudioVisualizerOptions): VisualizerTelemetry {
  const [telemetry, setTelemetry] = useState<VisualizerTelemetry>({
    mode: 'idle',
    sampleRateHz: null,
    fftSize: FFT_SIZE,
    binCount: FFT_SIZE / 2,
    errorReason: null,
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const elementSourceMapRef = useRef(new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>());
  const connectedNodeRef = useRef<AudioNode | null>(null);

  const loopbackStreamRef = useRef<MediaStream | null>(null);
  const loopbackSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const loopbackPromiseRef = useRef<Promise<MediaStream | null> | null>(null);

  const barLevelsRef = useRef<Float32Array>(new Float32Array(BAR_COUNT).fill(IDLE_HEIGHT_PCT));
  const rafIdRef = useRef<number | null>(null);
  const statusRef = useRef<PlaybackStatus>(status);
  statusRef.current = status;

  const isPlaying = status === 'playing';

  // Ensure single shared AudioContext + AnalyserNode
  const ensureAudioGraph = (): { ctx: AudioContext; analyser: AnalyserNode } | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return null;

    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const ctx = new AudioCtxCtor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0.78;
      analyser.minDecibels = -85;
      analyser.maxDecibels = -15;

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }

    const ctx = audioCtxRef.current;
    const analyser = analyserRef.current!;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Autoplay restriction may keep it suspended until user gesture
      });
    }
    return { ctx, analyser };
  };

  // Connect whichever audio source is actively producing sound
  useEffect(() => {
    let cancelled = false;

    const attachSource = async () => {
      if (!isPlaying) {
        if (status === 'idle' || status === 'ended') {
          setTelemetry((prev) => ({
            ...prev,
            mode: 'idle',
            errorReason: null,
          }));
        }
        return;
      }

      const graph = ensureAudioGraph();
      if (!graph) {
        setTelemetry({
          mode: 'unavailable',
          sampleRateHz: null,
          fftSize: FFT_SIZE,
          binCount: FFT_SIZE / 2,
          errorReason: 'Web Audio API unavailable',
        });
        return;
      }

      const { ctx, analyser } = graph;

      // 1. Prefer direct same-origin <audio>/<video> element if one is actively playing
      const localMedia = findActiveLocalMediaElement();
      if (localMedia) {
        try {
          let elemNode = elementSourceMapRef.current.get(localMedia);
          if (!elemNode) {
            elemNode = ctx.createMediaElementSource(localMedia);
            elementSourceMapRef.current.set(localMedia, elemNode);
            // Keep audio playing to speakers uninterrupted
            elemNode.connect(ctx.destination);
          }

          if (connectedNodeRef.current && connectedNodeRef.current !== elemNode) {
            try {
              connectedNodeRef.current.disconnect(analyser);
            } catch {
              // Ignore if not connected
            }
          }

          if (connectedNodeRef.current !== elemNode) {
            elemNode.connect(analyser);
            connectedNodeRef.current = elemNode;
          }

          if (!cancelled) {
            setTelemetry({
              mode: 'element',
              sampleRateHz: ctx.sampleRate,
              fftSize: analyser.fftSize,
              binCount: analyser.frequencyBinCount,
              errorReason: null,
            });
          }
          return;
        } catch {
          // Fall through to loopback if element capture fails (e.g. CORS)
        }
      }

      // 2. Otherwise capture system loopback audio via Electron getDisplayMedia (for YouTube IFrame / Chrome Ext)
      const existingStream = loopbackStreamRef.current;
      const existingTrack = existingStream?.getAudioTracks()[0];

      if (existingStream && existingTrack && existingTrack.readyState === 'live') {
        if (!loopbackSourceRef.current) {
          loopbackSourceRef.current = ctx.createMediaStreamSource(existingStream);
        }
        const streamNode = loopbackSourceRef.current;
        if (connectedNodeRef.current && connectedNodeRef.current !== streamNode) {
          try {
            connectedNodeRef.current.disconnect(analyser);
          } catch {
            // Ignore
          }
        }
        if (connectedNodeRef.current !== streamNode) {
          streamNode.connect(analyser);
          connectedNodeRef.current = streamNode;
        }

        if (!cancelled) {
          setTelemetry({
            mode: 'loopback',
            sampleRateHz: ctx.sampleRate,
            fftSize: analyser.fftSize,
            binCount: analyser.frequencyBinCount,
            errorReason: null,
          });
        }
        return;
      }

      // Need to acquire loopback stream
      if (!navigator.mediaDevices?.getDisplayMedia) {
        if (!cancelled) {
          setTelemetry({
            mode: 'unavailable',
            sampleRateHz: null,
            fftSize: FFT_SIZE,
            binCount: FFT_SIZE / 2,
            errorReason: 'System audio capture unsupported',
          });
        }
        return;
      }

      if (!cancelled) {
        setTelemetry((prev) => ({
          ...prev,
          mode: 'connecting',
          errorReason: null,
        }));
      }

      try {
        if (!loopbackPromiseRef.current) {
          loopbackPromiseRef.current = navigator.mediaDevices
            .getDisplayMedia({ video: true, audio: true })
            .then((stream) => {
              // Immediately stop video tracks so only loopback audio remains
              for (const vt of stream.getVideoTracks()) {
                vt.stop();
                stream.removeTrack(vt);
              }
              if (stream.getAudioTracks().length === 0) {
                return null;
              }
              return stream;
            })
            .catch(() => null)
            .finally(() => {
              loopbackPromiseRef.current = null;
            });
        }

        const stream = await loopbackPromiseRef.current;
        if (cancelled) return;

        if (!stream || stream.getAudioTracks().length === 0) {
          setTelemetry({
            mode: 'unavailable',
            sampleRateHz: null,
            fftSize: FFT_SIZE,
            binCount: FFT_SIZE / 2,
            errorReason: 'Audio loopback unavailable',
          });
          return;
        }

        loopbackStreamRef.current = stream;
        const audioTrack = stream.getAudioTracks()[0];
        audioTrack.onended = () => {
          loopbackStreamRef.current = null;
          loopbackSourceRef.current = null;
          connectedNodeRef.current = null;
        };

        const streamNode = ctx.createMediaStreamSource(stream);
        loopbackSourceRef.current = streamNode;

        if (connectedNodeRef.current && connectedNodeRef.current !== streamNode) {
          try {
            connectedNodeRef.current.disconnect(analyser);
          } catch {
            // Ignore
          }
        }
        streamNode.connect(analyser);
        connectedNodeRef.current = streamNode;

        setTelemetry({
          mode: 'loopback',
          sampleRateHz: ctx.sampleRate,
          fftSize: analyser.fftSize,
          binCount: analyser.frequencyBinCount,
          errorReason: null,
        });
      } catch {
        if (!cancelled) {
          setTelemetry({
            mode: 'unavailable',
            sampleRateHz: null,
            fftSize: FFT_SIZE,
            binCount: FFT_SIZE / 2,
            errorReason: 'Audio capture permission denied',
          });
        }
      }
    };

    void attachSource();

    return () => {
      cancelled = true;
    };
  }, [isPlaying, status, sourceId, trackKey]);

  // Real-time 60fps requestAnimationFrame loop with smooth decay & idle auto-stop
  useEffect(() => {
    const paintBars = () => {
      const bars = barRefs.current;
      const levels = barLevelsRef.current;
      for (let i = 0; i < BAR_COUNT; i++) {
        const el = bars[i];
        if (el) {
          el.style.height = `${levels[i].toFixed(1)}%`;
        }
      }
    };

    const tick = () => {
      const playingNow = statusRef.current === 'playing';
      const analyser = analyserRef.current;
      const freqData = freqDataRef.current;
      const levels = barLevelsRef.current;

      let allSettled = !playingNow;

      if (playingNow && analyser && freqData && connectedNodeRef.current) {
        analyser.getByteFrequencyData(freqData);

        for (let i = 0; i < BAR_COUNT; i++) {
          const [startBin, endBin] = FREQUENCY_BANDS[i];
          const clampedEnd = Math.min(endBin, freqData.length - 1);
          let sum = 0;
          let peak = 0;
          let count = 0;

          for (let b = startBin; b <= clampedEnd; b++) {
            const v = freqData[b];
            sum += v;
            if (v > peak) peak = v;
            count++;
          }

          const avg = count > 0 ? sum / count : 0;
          // Blend average & peak for musical responsiveness
          const blended = avg * 0.65 + peak * 0.35;
          const normalized = Math.pow(blended / 255, 0.85);
          const target = MIN_HEIGHT_PCT + normalized * (MAX_HEIGHT_PCT - MIN_HEIGHT_PCT);

          const prev = levels[i];
          if (target > prev) {
            levels[i] = prev + (target - prev) * 0.45;
          } else {
            levels[i] = Math.max(target, prev * 0.86);
          }
        }
        allSettled = false;
      } else {
        // Smooth decay back to idle floor
        for (let i = 0; i < BAR_COUNT; i++) {
          const prev = levels[i];
          const next = IDLE_HEIGHT_PCT + (prev - IDLE_HEIGHT_PCT) * 0.84;
          if (Math.abs(next - IDLE_HEIGHT_PCT) > 0.25) {
            levels[i] = next;
            allSettled = false;
          } else {
            levels[i] = IDLE_HEIGHT_PCT;
          }
        }
      }

      paintBars();

      if (!allSettled) {
        rafIdRef.current = requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
      }
    };

    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(tick);
    }

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [isPlaying, telemetry.mode, barRefs]);

  // Full cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (connectedNodeRef.current && analyserRef.current) {
        try {
          connectedNodeRef.current.disconnect(analyserRef.current);
        } catch {
          // Ignore
        }
      }
      connectedNodeRef.current = null;
      loopbackSourceRef.current = null;
      if (loopbackStreamRef.current) {
        for (const track of loopbackStreamRef.current.getTracks()) {
          track.stop();
        }
        loopbackStreamRef.current = null;
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      analyserRef.current = null;
      freqDataRef.current = null;
    };
  }, []);

  return telemetry;
}
