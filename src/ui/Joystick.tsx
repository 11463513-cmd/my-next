import { useCallback, useRef, useState } from 'react';

interface Props {
  onChange: (x: number, y: number) => void;
}

/** 360° virtual analog stick: mouse + multi-touch, pointer capture per touch. */
export default function Joystick({ onChange }: Props) {
  const baseRef = useRef<HTMLDivElement>(null);
  const pidRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });

  const apply = useCallback(
    (clientX: number, clientY: number) => {
      const el = baseRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const max = r.width / 2 - 14;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > max) {
        dx = (dx / d) * max;
        dy = (dy / d) * max;
      }
      const nx = dx / max;
      const ny = -dy / max; // engine: moveY forward positive
      setKnob({ x: dx, y: dy, active: true });
      onChange(Math.abs(nx) < 0.08 ? 0 : nx, Math.abs(ny) < 0.08 ? 0 : ny);
    },
    [onChange]
  );

  const isSprint = Math.hypot(knob.x, knob.y) / ((baseRef.current?.clientWidth || 140) / 2 - 14) > 0.86;

  return (
    <div className="pointer-events-auto select-none touch-none">
      <div
        ref={baseRef}
        onPointerDown={(e) => {
          e.preventDefault();
          if (pidRef.current !== null) return;
          pidRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
          apply(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== pidRef.current) return;
          e.preventDefault();
          apply(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerId !== pidRef.current) return;
          pidRef.current = null;
          setKnob({ x: 0, y: 0, active: false });
          onChange(0, 0);
        }}
        onPointerCancel={(e) => {
          if (e.pointerId !== pidRef.current) return;
          pidRef.current = null;
          setKnob({ x: 0, y: 0, active: false });
          onChange(0, 0);
        }}
        onContextMenu={(e) => e.preventDefault()}
        className="relative rounded-full glass-strong touch-none"
        style={{
          width: 'clamp(116px, 23vmin, 170px)',
          height: 'clamp(116px, 23vmin, 170px)',
          background: 'radial-gradient(circle at 50% 45%, rgba(34,230,255,0.16), rgba(5,10,24,0.6) 70%)',
          boxShadow: knob.active
            ? '0 0 26px rgba(34,230,255,0.45), inset 0 0 22px rgba(34,230,255,0.16)'
            : '0 8px 28px rgba(0,0,0,0.5), inset 0 0 16px rgba(120,200,255,0.08)',
          transition: 'box-shadow 120ms linear',
        }}
      >
        {/* direction ticks */}
        <div className="pointer-events-none absolute inset-0">
          {['▲', '▼', '◀', '▶'].map((g, i) => (
            <span
              key={g}
              className="absolute text-[10px] sm:text-xs text-cyan-200/45 font-hud"
              style={[
                { left: '50%', top: '5%', transform: 'translateX(-50%)' },
                { left: '50%', bottom: '5%', transform: 'translateX(-50%)' },
                { left: '5%', top: '50%', transform: 'translateY(-50%)' },
                { right: '5%', top: '50%', transform: 'translateY(-50%)' },
              ][i]}
            >
              {g}
            </span>
          ))}
          <div className="absolute inset-[18%] rounded-full border border-cyan-300/15" />
        </div>
        {/* knob */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 rounded-full"
          style={{
            width: '42%',
            height: '42%',
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
            background: isSprint
              ? 'radial-gradient(circle at 35% 30%, #ffffff, #22e6ff 55%, #0a7ea6 100%)'
              : 'radial-gradient(circle at 35% 30%, #f2fbff, #8bd8ee 45%, #1c5f7a 100%)',
            border: '2px solid rgba(255,255,255,0.75)',
            boxShadow: isSprint
              ? '0 0 22px rgba(34,230,255,0.95), 0 4px 12px rgba(0,0,0,0.6)'
              : '0 4px 12px rgba(0,0,0,0.55)',
            transition: knob.active ? 'box-shadow 80ms linear' : 'transform 120ms ease-out, box-shadow 120ms linear',
          }}
        >
          {isSprint && (
            <span className="absolute inset-0 grid place-items-center text-[9px] font-display tracking-widest text-[#04131c]">
              SPRINT
            </span>
          )}
        </div>
      </div>
      <div className="mt-1 text-center text-[10px] sm:text-xs tracking-[0.25em] text-cyan-100/60 font-hud">
        MOVE · PUSH EDGE = SPRINT
      </div>
    </div>
  );
}
