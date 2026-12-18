import { useCallback, useEffect, useRef, useState } from 'react';
import { BrawlEngine } from '../game/engine';
import type { ActionName, HudSnapshot, MatchConfig } from '../game/types';
import MatchHud from './MatchHud';

interface Props {
  config: MatchConfig;
  onExit: () => void;
}

export default function Match({ config, onExit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BrawlEngine | null>(null);
  const hudRef = useRef<HudSnapshot | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const joyRef = useRef({ x: 0, y: 0 });
  const blockTouchRef = useRef(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);

  const applyInput = useCallback(() => {
    const e = engineRef.current;
    if (!e) return;
    const k = keysRef.current;
    let kx = 0;
    let ky = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) kx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) kx += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) ky += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) ky -= 1;
    const kl = Math.hypot(kx, ky);
    if (kl > 1) {
      kx /= kl;
      ky /= kl;
    }
    const j = joyRef.current;
    let mx = kx + j.x;
    let my = ky + j.y;
    const ml = Math.hypot(mx, my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
    }
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(j.x, j.y) > 0.86;
    e.setInput({ moveX: mx, moveY: my, sprint, block: k.has('KeyB') || blockTouchRef.current });
  }, []);

  // ------------------------------------------------ engine lifecycle
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setFatal(null);
    let engine: BrawlEngine | null = null;
    try {
      const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      const quality: 'high' | 'low' = coarse || window.innerWidth < 820 ? 'low' : 'high';
      engine = new BrawlEngine(canvas, {
        config,
        quality,
        onHud: (h) => {
          hudRef.current = h;
          setHud(h);
        },
        onError: (msg) => setFatal(msg),
      });
      engineRef.current = engine;
      engine.start();
    } catch (err) {
      console.error(err);
      engineRef.current = null;
      setFatal(
        'WebGL could not be initialised in this browser. Enable hardware acceleration or try a WebGL-capable browser.'
      );
    }
    return () => {
      try {
        engine?.dispose();
      } catch {
        /* ignore */
      }
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  // ------------------------------------------------ keyboard
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const code = e.code;
      const isGameKey =
        code.startsWith('Key') ||
        code.startsWith('Arrow') ||
        code === 'Space' ||
        code === 'ShiftLeft' ||
        code === 'ShiftRight';
      if (!isGameKey) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();

      if (e.repeat) {
        applyInput();
        return;
      }

      keysRef.current.add(code);
      applyInput();

      const eng = engineRef.current;
      if (!eng) return;
      switch (code) {
        case 'KeyJ':
          eng.pressAction('punch');
          break;
        case 'KeyK':
          eng.pressAction('kick');
          break;
        case 'KeyL':
          eng.pressAction('slam');
          break;
        case 'Space':
          eng.pressAction('jump');
          break;
        case 'KeyF':
          eng.pressAction('finisher');
          break;
        case 'KeyB':
          eng.pressAction('block');
          break;
        case 'KeyC':
          eng.toggleCamera();
          break;
        case 'KeyQ':
          eng.switchPlayer();
          break;
        case 'KeyM':
          eng.setMuted(!(hudRef.current?.muted ?? false));
          break;
        default:
          break;
      }
    };

    const up = (e: KeyboardEvent) => {
      if (keysRef.current.delete(e.code)) applyInput();
    };
    const clear = () => {
      if (keysRef.current.size) {
        keysRef.current.clear();
        applyInput();
      }
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', clear);
    };
  }, [applyInput]);

  // ------------------------------------------------ UI callbacks
  const onAction = useCallback((n: ActionName) => {
    engineRef.current?.pressAction(n);
  }, []);
  const onBlockHold = useCallback(
    (down: boolean) => {
      blockTouchRef.current = down;
      applyInput();
    },
    [applyInput]
  );
  const onJoystick = useCallback(
    (x: number, y: number) => {
      joyRef.current.x = x;
      joyRef.current.y = y;
      applyInput();
    },
    [applyInput]
  );
  const onToggleCamera = useCallback(() => engineRef.current?.toggleCamera(), []);
  const onSwitchPlayer = useCallback(() => engineRef.current?.switchPlayer(), []);
  const onMute = useCallback(() => {
    const e = engineRef.current;
    if (e) e.setMuted(!(hudRef.current?.muted ?? false));
  }, []);
  const onRematch = useCallback(() => {
    keysRef.current.clear();
    joyRef.current.x = 0;
    joyRef.current.y = 0;
    blockTouchRef.current = false;
    engineRef.current?.setupInputReset?.();
    engineRef.current?.requestRematch();
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#05060f]">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full touch-none" />

      {!fatal && hud && (
        <MatchHud
          hud={hud}
          config={config}
          onAction={onAction}
          onBlockHold={onBlockHold}
          onJoystick={onJoystick}
          onToggleCamera={onToggleCamera}
          onSwitchPlayer={onSwitchPlayer}
          onMute={onMute}
          onRematch={onRematch}
          onExit={onExit}
        />
      )}

      {!fatal && !hud && (
        <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center">
          <div className="glass-strong rounded-2xl px-5 py-3 text-center">
            <div className="font-display text-2xl text-cyan-200 animate-pulse">FC 27 · GRAND THEFT BRAWL 8K</div>
            <div className="mt-1 font-hud text-xs tracking-[0.3em] text-white/60">WALKING OUT TO THE PITCH…</div>
          </div>
        </div>
      )}

      {fatal && (
        <div className="pointer-events-auto absolute inset-0 z-40 grid place-items-center bg-black/80 p-4">
          <div className="glass-strong rounded-2xl p-6 max-w-md text-center">
            <div className="font-display text-2xl text-hot">MATCH ABORTED</div>
            <div className="mt-2 font-hud text-sm text-white/75 leading-snug">{fatal}</div>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl px-4 py-2 font-display tracking-wider text-[#04131c]"
                style={{ background: 'linear-gradient(100deg,#22e6ff,#7dff6a)' }}
              >
                RELOAD
              </button>
              <button type="button" onClick={onExit} className="rounded-xl px-4 py-2 font-display tracking-wider glass text-white">
                BACK TO SETUP
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
