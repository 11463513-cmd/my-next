import { useRef, type ReactNode } from 'react';
import { teamById } from '../game/data';
import type { ActionName, HudSnapshot, MatchConfig, RadarDot, TeamDef } from '../game/types';
import Joystick from './Joystick';

interface Props {
  hud: HudSnapshot;
  config: MatchConfig;
  onAction: (n: ActionName) => void;
  onBlockHold: (down: boolean) => void;
  onJoystick: (x: number, y: number) => void;
  onToggleCamera: () => void;
  onSwitchPlayer: () => void;
  onMute: () => void;
  onRematch: () => void;
  onExit: () => void;
}

const CD_MAX = { punch: 0.55, kick: 1.3, slam: 2.5, jump: 1.15 } as const;

function fmtTime(s: number) {
  const t = Math.max(0, Math.floor(s));
  const m = Math.floor(t / 60);
  const ss = t % 60;
  return `${m}:${ss.toString().padStart(2, '0')}`;
}

function TeamDot({ team, size = 'sm' }: { team: TeamDef; size?: 'sm' | 'md' }) {
  const px = size === 'sm' ? 22 : 30;
  return (
    <span
      className="inline-grid place-items-center rounded-full font-display shrink-0"
      style={{
        width: px,
        height: px,
        background: `linear-gradient(140deg, ${team.jersey} 0%, ${team.jersey} 55%, ${team.jerseyAlt} 55%, ${team.jerseyAlt} 100%)`,
        border: `2px solid ${team.accent}`,
        fontSize: px * 0.33,
        color: '#fff',
        textShadow: '0 1px 2px rgba(0,0,0,0.9)',
      }}
    >
      {team.emblem}
    </span>
  );
}

/* ------------------------------------------------------------------ RADAR */
function Radar({ dots }: { dots: RadarDot[] }) {
  const prevRef = useRef<{ x: number; z: number } | null>(null);
  const angRef = useRef(0);
  const S = 0.84;

  const player = dots.find((d) => d.player);
  if (player) {
    const p = prevRef.current;
    if (p) {
      const dx = player.x - p.x;
      const dz = player.z - p.z;
      if (Math.hypot(dx, dz) > 0.06) angRef.current = (Math.atan2(dx, -dz) * 180) / Math.PI;
    }
    prevRef.current = { x: player.x, z: player.z };
  }

  const hx = 48 * S;
  const hz = 30 * S;
  const bx = (48 - 16.5) * S;
  const bz = 20.16 * S;

  return (
    <div
      className="pointer-events-none relative rounded-full glass-strong overflow-hidden shrink-0"
      style={{
        width: 'clamp(82px, 15.5vmin, 124px)',
        height: 'clamp(82px, 15.5vmin, 124px)',
        background: 'radial-gradient(circle at 50% 50%, rgba(10,24,46,0.85), rgba(4,8,20,0.92))',
        boxShadow: '0 0 20px rgba(34,230,255,0.22), 0 6px 22px rgba(0,0,0,0.55)',
      }}
    >
      <svg viewBox="-50 -50 100 100" className="absolute inset-0 h-full w-full">
        {/* pitch */}
        <rect x={-hx} y={-hz} width={hx * 2} height={hz * 2} rx={2.5} fill="rgba(38,120,80,0.22)" stroke="rgba(120,230,255,0.42)" strokeWidth={1.1} />
        <line x1={0} y1={-hz} x2={0} y2={hz} stroke="rgba(150,230,255,0.28)" strokeWidth={0.9} />
        <circle cx={0} cy={0} r={7.7} fill="none" stroke="rgba(150,230,255,0.28)" strokeWidth={0.9} />
        <circle cx={0} cy={0} r={1.2} fill="rgba(150,230,255,0.45)" />
        <rect x={-hx} y={-bz / 2} width={hx - bx} height={bz} fill="none" stroke="rgba(150,230,255,0.25)" strokeWidth={0.9} />
        <rect x={bx} y={-bz / 2} width={hx - bx} height={bz} fill="none" stroke="rgba(150,230,255,0.25)" strokeWidth={0.9} />
        {/* dots */}
        {dots.map((d, i) => {
          if (d.player) return null;
          const col = d.team === 0 ? '#3fa9ff' : '#ff4757';
          return (
            <circle
              key={i}
              cx={d.x * S}
              cy={d.z * S}
              r={d.ko ? 1.2 : 2.25}
              fill={col}
              opacity={d.ko ? 0.3 : 0.95}
              stroke={d.ko ? 'none' : 'rgba(0,0,0,0.55)'}
              strokeWidth={0.5}
            />
          );
        })}
        {/* player arrow (white, points where they are facing) */}
        {player && (
          <g transform={`translate(${player.x * S} ${player.z * S}) rotate(${player.ko ? 0 : angRef.current})`}>
            {!player.ko && <circle r={5.6} fill="rgba(255,255,255,0.16)" />}
            <path
              d="M 0 -5 L 3.7 3.7 L 0 1.8 L -3.7 3.7 Z"
              fill="#ffffff"
              stroke="#04131c"
              strokeWidth={0.7}
              opacity={player.ko ? 0.5 : 1}
            />
          </g>
        )}
      </svg>
      {/* legend */}
      <div className="absolute -bottom-0 left-1/2 -translate-x-1/2 translate-y-full pt-1 flex items-center gap-2 text-[8px] sm:text-[9px] font-hud tracking-widest text-white/55 whitespace-nowrap">
        <span className="inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#3fa9ff]" /> YOU/TEAM
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#ff4757]" /> RIVAL
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ BUTTONS */
function ActionButton({
  label,
  hint,
  color,
  onPress,
  onHold,
  cd,
  cdMax,
  readyPct,
  disabled,
  large,
}: {
  label: string;
  hint: string;
  color: string;
  onPress: () => void;
  onHold?: (down: boolean) => void;
  cd?: number;
  cdMax?: number;
  readyPct?: number;
  disabled?: boolean;
  large?: boolean;
}) {
  const R = 44;
  const C = 2 * Math.PI * R;
  const frac = cdMax && cd != null ? Math.max(0, Math.min(1, cd / cdMax)) : 0;
  const prog = readyPct != null ? Math.max(0, Math.min(1, readyPct / 100)) : 0;
  const arcFrac = readyPct != null ? prog : frac;
  const arcColor = readyPct != null ? '#ffd166' : color;
  const finReady = readyPct != null && readyPct >= 100;
  const size = large ? 'clamp(76px, 14.5vmin, 106px)' : 'clamp(54px, 10.5vmin, 76px)';

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        if (disabled) return;
        onHold?.(true);
        onPress();
      }}
      onPointerUp={() => onHold?.(false)}
      onPointerCancel={() => onHold?.(false)}
      onLostPointerCapture={() => onHold?.(false)}
      onContextMenu={(e) => e.preventDefault()}
      className="relative grid place-items-center rounded-full glass-strong select-none touch-none font-display active:scale-90 transition-transform duration-75 disabled:opacity-45 disabled:active:scale-100"
      style={{
        width: size,
        height: size,
        borderColor: color,
        boxShadow:
          disabled && !finReady
            ? 'none'
            : finReady
              ? `0 0 28px ${color}, inset 0 0 20px ${color}44`
              : `0 0 15px ${color}55, inset 0 0 12px ${color}22`,
        animation: finReady ? 'pulse-ring 1.1s ease-out infinite' : undefined,
      }}
    >
      <span
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{ background: `radial-gradient(circle at 50% 38%, ${color}33 0%, rgba(6,10,24,0.25) 62%, rgba(6,10,24,0.65) 100%)` }}
      />
      <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full -rotate-90">
        <circle cx={50} cy={50} r={R} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth={4} />
        {arcFrac > 0.001 && (
          <circle
            cx={50}
            cy={50}
            r={R}
            fill="none"
            stroke={arcColor}
            strokeWidth={4.5}
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - arcFrac)}
            style={{ filter: `drop-shadow(0 0 4px ${arcColor})` }}
          />
        )}
      </svg>
      <span className="relative z-10 flex flex-col items-center leading-none px-1">
        <span
          className="font-display tracking-[0.06em] text-white"
          style={{
            fontSize: large ? 'clamp(15px,2.7vmin,20px)' : 'clamp(10px,1.8vmin,13px)',
            textShadow: `0 0 10px ${color}, 0 1px 2px rgba(0,0,0,0.9)`,
          }}
        >
          {label}
        </span>
        <span className="mt-0.5 font-hud tracking-[0.16em] text-white/60" style={{ fontSize: large ? 'clamp(8px,1.4vmin,10px)' : 'clamp(7px,1.2vmin,9px)' }}>
          {hint}
        </span>
      </span>
    </button>
  );
}

function TopButton({
  children,
  onClick,
  active,
  tone = '#22e6ff',
}: {
  children: ReactNode;
  onClick: () => void;
  active?: boolean;
  tone?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={(e) => e.preventDefault()}
      className={`pointer-events-auto rounded-xl glass px-2 py-1.5 sm:px-3 sm:py-2 font-hud font-bold text-[9px] sm:text-[11px] tracking-[0.12em] whitespace-nowrap transition-all duration-100 active:scale-95 hover:bg-white/12 ${
        active ? 'text-[#04131c]' : 'text-cyan-50'
      }`}
      style={
        active
          ? { background: `linear-gradient(100deg, ${tone}, #ffffff)`, borderColor: tone, boxShadow: `0 0 16px ${tone}88` }
          : undefined
      }
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ HUD */
export default function MatchHud({
  hud,
  config,
  onAction,
  onBlockHold,
  onJoystick,
  onToggleCamera,
  onSwitchPlayer,
  onMute,
  onRematch,
  onExit,
}: Props) {
  const teamA = teamById(config.teamA);
  const teamB = teamById(config.teamB);
  const hpRatio = Math.max(0, Math.min(1, hud.hp / Math.max(1, hud.maxHp)));
  const hpColor = hpRatio > 0.55 ? '#5dff9d' : hpRatio > 0.28 ? '#ffd166' : '#ff3b4e';
  const isFight = !!hud.banner && hud.banner.toUpperCase().includes('FIGHT');
  const finReady = hud.finisher >= 100;
  const over = hud.phase === 'over' && hud.winner !== null;
  const youWon = hud.winner === 'A';
  const winnerTeam = youWon ? teamA : teamB;
  const loserTeam = youWon ? teamB : teamA;
  const survivors = youWon ? hud.aliveA : hud.aliveB;

  const statusChips: string[] = [];
  if (hud.grabbed) statusChips.push('GRABBED!');
  if (hud.onPost) statusChips.push('ON THE GOALPOST — JUMP TO DIVE!');
  if (hud.blocking) statusChips.push('GUARD UP');
  if (hud.sprint) statusChips.push('SPRINT');

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none font-hud">
      {/* siren flash during the FORGET THE BALL moment */}
      {isFight && (
        <div
          className="pointer-events-none absolute inset-0 animate-siren-flash"
          style={{ background: 'radial-gradient(120% 90% at 50% 50%, rgba(255,45,122,0.55) 0%, rgba(255,45,122,0.0) 70%)' }}
        />
      )}

      {/* ============ TOP: brand (desktop) + controls right ============ */}
      <div className="absolute left-3 top-3 z-30 hidden lg:flex flex-col leading-tight">
        <span className="font-display text-lg text-white text-stroke">FC 27</span>
        <span className="font-display text-[11px] tracking-[0.22em] text-hot">GRAND THEFT BRAWL 8K</span>
      </div>

      <div className="pointer-events-auto absolute right-2 top-[118px] sm:top-3 z-30 flex flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-2">
        <TopButton onClick={onToggleCamera} active={hud.camera === 'first'} tone="#7dff6a">
          CAM: {hud.camera === 'first' ? '1ST PERSON' : '3RD PERSON'}
        </TopButton>
        <TopButton onClick={onSwitchPlayer} tone="#ffd166">
          SWITCH PLAYER
        </TopButton>
        <TopButton onClick={onMute} tone="#ff8a3d">
          {hud.muted ? 'MUTED' : 'SOUND ON'}
        </TopButton>
      </div>

      {/* ============ TOP CENTER: broadcast scoreboard ============ */}
      <div className="absolute left-1/2 top-2 sm:top-3 z-30 -translate-x-1/2 flex flex-col items-center gap-1">
        <div className="glass-strong rounded-2xl px-2.5 sm:px-4 py-1.5 flex items-center gap-2 sm:gap-3">
          <TeamDot team={teamA} size="sm" />
          <div className="flex items-center gap-1 sm:gap-1.5">
            <span className="hidden xs:inline sm:inline font-hud text-[10px] tracking-[0.22em] text-cyan-200/85">ALIVE</span>
            <span className="font-display text-2xl sm:text-3xl leading-none text-white text-stroke">{hud.aliveA}</span>
            <span className="font-display text-base sm:text-xl leading-none text-hot px-0.5">VS</span>
            <span className="font-display text-2xl sm:text-3xl leading-none text-white text-stroke">{hud.aliveB}</span>
          </div>
          <TeamDot team={teamB} size="sm" />
        </div>

        <div className="flex items-center gap-1.5 text-[9px] sm:text-[11px] tracking-[0.16em] text-white/80">
          <span className="rounded-full bg-black/55 px-2 py-0.5 border border-white/10">{fmtTime(hud.time)}</span>
          <span
            className="rounded-full px-2 py-0.5 border font-bold"
            style={
              hud.phase === 'kickoff'
                ? { borderColor: '#22e6ff', color: '#aef4ff', background: 'rgba(8,30,46,0.6)' }
                : hud.phase === 'brawl'
                  ? { borderColor: '#ff2d7a', color: '#ffb3d0', background: 'rgba(50,6,24,0.6)' }
                  : { borderColor: '#ffd166', color: '#ffe9ad', background: 'rgba(46,34,6,0.6)' }
            }
          >
            {hud.phase === 'kickoff'
              ? `KICKOFF IN ${hud.kickoffT.toFixed(1)}s — GET TO THE BALL`
              : hud.phase === 'brawl'
                ? 'LAST TEAM STANDING'
                : 'MATCH OVER'}
          </span>
        </div>

        {/* controlled fighter hull */}
        <div className="w-[min(62vw,300px)] sm:w-[340px] mt-0.5">
          <div className="flex justify-between items-end text-[9px] sm:text-[10px] tracking-[0.14em] text-white/75">
            <span className="truncate text-cyan-100 font-bold">P1 · {hud.controlLabel}</span>
            <span className="shrink-0 pl-2">
              {hud.hp}/{hud.maxHp} HP
            </span>
          </div>
          <div className="mt-0.5 h-2 sm:h-2.5 rounded-full bg-black/65 border border-white/15 overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-150"
              style={{ width: `${hpRatio * 100}%`, background: hpColor, boxShadow: `0 0 12px ${hpColor}` }}
            />
          </div>
          {statusChips.length > 0 && (
            <div className="mt-1 flex justify-center gap-1 flex-wrap">
              {statusChips.map((s) => (
                <span
                  key={s}
                  className="rounded-full bg-black/60 border border-white/15 px-2 py-0.5 text-[8px] sm:text-[9px] tracking-[0.14em] text-gold"
                >
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* live combo */}
        {hud.combo >= 2 && (
          <div
            className="font-display text-xl sm:text-3xl leading-none text-gold text-stroke"
            style={{ textShadow: '0 0 18px rgba(255,209,102,0.9)', transform: `rotate(-3deg) scale(${1 + Math.min(hud.combo, 12) * 0.015})` }}
          >
            x{hud.combo} <span className="text-[0.5em] tracking-[0.2em] align-middle">COMBO</span>
          </div>
        )}
      </div>

      {/* ============ BANNER ============ */}
      {hud.banner && (
        <div className="absolute inset-x-0 top-[27%] sm:top-[30%] z-30 flex justify-center pointer-events-none px-3">
          <div key={hud.bannerKey} className="animate-banner-slam text-center">
            {isFight ? (
              <>
                <div
                  className="font-display leading-[0.9] text-[clamp(30px,7.6vw,92px)] tracking-tight"
                  style={{
                    backgroundImage: 'linear-gradient(180deg, #ffffff 0%, #ffd166 30%, #ff2d7a 74%, #ff6b1a 100%)',
                    WebkitBackgroundClip: 'text',
                    backgroundClip: 'text',
                    color: 'transparent',
                    filter: 'drop-shadow(0 0 22px rgba(255,45,122,0.85)) drop-shadow(0 5px 0 rgba(0,0,0,0.65))',
                  }}
                >
                  {hud.banner}
                </div>
                <div className="mt-1 font-hud text-[clamp(10px,1.9vw,18px)] tracking-[0.34em] text-white/90">
                  ⚠ THE BALL IS DEAD · 22-FIGHTER WAR · LAST TEAM STANDING ⚠
                </div>
              </>
            ) : (
              <div
                className="font-display leading-none text-[clamp(24px,5.4vw,64px)] tracking-wide text-cyan-100"
                style={{ textShadow: '0 0 20px rgba(34,230,255,0.8), 0 4px 0 rgba(0,0,0,0.6)' }}
              >
                {hud.banner}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============ MESSAGE TOAST ============ */}
      {hud.message && (
        <div className="absolute inset-x-0 top-[45%] z-30 flex justify-center pointer-events-none px-4">
          <div
            key={hud.messageKey}
            className="animate-float-up rounded-full glass-strong px-3.5 py-1.5 font-hud font-bold text-[11px] sm:text-sm tracking-[0.16em] text-white/95 text-center"
          >
            {hud.message}
          </div>
        </div>
      )}

      {/* ============ RADAR (bottom-left, above joystick) ============ */}
      <div className="absolute left-2 sm:left-4 bottom-2 sm:bottom-4 z-30 flex flex-col items-start gap-1.5 sm:gap-2.5">
        <div className="mb-3">
          <Radar dots={hud.radar} />
        </div>
        <Joystick onChange={onJoystick} />
      </div>

      {/* ============ ACTION BUTTONS (bottom-right) ============ */}
      <div className="pointer-events-auto absolute right-2 sm:right-4 bottom-2 sm:bottom-4 z-30 grid grid-cols-3 gap-1.5 sm:gap-2.5 items-center justify-items-center">
        <ActionButton
          label="BLOCK"
          hint="HOLD · B"
          color={hud.blocking ? '#7df9ff' : '#4da3ff'}
          onPress={() => onAction('block')}
          onHold={onBlockHold}
        />
        <ActionButton
          label="FINISHER"
          hint={finReady ? 'F · READY!' : `${hud.finisher}%`}
          color="#ffd166"
          onPress={() => onAction('finisher')}
          readyPct={hud.finisher}
          disabled={!finReady}
          large
        />
        <ActionButton label="JUMP" hint="SPACE" color="#7dff6a" onPress={() => onAction('jump')} cd={hud.cd.jump} cdMax={CD_MAX.jump} />
        <ActionButton label="KICK" hint="K" color="#ff8a3d" onPress={() => onAction('kick')} cd={hud.cd.kick} cdMax={CD_MAX.kick} />
        <ActionButton label="SLAM" hint="L" color="#ff2d7a" onPress={() => onAction('slam')} cd={hud.cd.slam} cdMax={CD_MAX.slam} />
        <ActionButton label="PUNCH" hint="J" color="#22e6ff" onPress={() => onAction('punch')} cd={hud.cd.punch} cdMax={CD_MAX.punch} />
      </div>

      {/* ============ KEYBOARD HINTS (desktop) ============ */}
      <div className="absolute left-1/2 bottom-2 z-20 hidden lg:flex -translate-x-1/2 items-center gap-2 rounded-full glass px-3 py-1 text-[10px] tracking-[0.12em] text-white/45 whitespace-nowrap">
        <span>WASD MOVE</span>
        <span className="text-white/20">·</span>
        <span>SHIFT SPRINT</span>
        <span className="text-white/20">·</span>
        <span>DRAG ORBIT</span>
        <span className="text-white/20">·</span>
        <span>J PUNCH · K KICK · L SLAM · SPACE JUMP</span>
        <span className="text-white/20">·</span>
        <span>B BLOCK · F FINISHER</span>
        <span className="text-white/20">·</span>
        <span>C CAM · Q SWITCH · M MUTE</span>
      </div>

      {/* ============ VICTORY / DEFEAT OVERLAY ============ */}
      {over && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/72 backdrop-blur-md p-3 sm:p-6">
          <div className="glass-strong rounded-3xl p-5 sm:p-8 w-full max-w-lg text-center animate-banner-slam">
            <div className="font-hud text-[10px] sm:text-xs tracking-[0.4em] text-cyan-200/80">
              FINAL BELL · LAST TEAM STANDING
            </div>
            <div className="mt-2 flex items-center justify-center gap-3">
              <TeamDot team={winnerTeam} size="md" />
              <div
                className="font-display text-[clamp(28px,6vw,54px)] leading-none text-stroke"
                style={{
                  backgroundImage: youWon
                    ? 'linear-gradient(180deg, #ffffff, #ffd166 55%, #ff9f1a)'
                    : 'linear-gradient(180deg, #ffffff, #ff5470 60%, #b3122f)',
                  WebkitBackgroundClip: 'text',
                  backgroundClip: 'text',
                  color: 'transparent',
                  filter: 'drop-shadow(0 0 16px rgba(255,209,102,0.45))',
                }}
              >
                {winnerTeam.short} WINS!
              </div>
              <TeamDot team={winnerTeam} size="md" />
            </div>
            <div className="mt-1.5 font-hud text-sm sm:text-base text-white/80">
              {winnerTeam.name} · {youWon ? 'YOUR TEAM STANDS TALL' : 'YOUR TEAM IS DOWN'}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-3">
              <div className="rounded-2xl bg-black/40 border border-white/10 p-3">
                <div className="text-[9px] tracking-[0.24em] text-white/45">SURVIVORS</div>
                <div className="font-display text-2xl sm:text-3xl text-gold">
                  {survivors} <span className="text-base text-white/45">/ 11</span>
                </div>
                <div className="mt-1 flex items-center justify-center gap-1.5 text-[10px] tracking-widest text-white/55">
                  <TeamDot team={winnerTeam} size="sm" />
                  <span className="truncate">{winnerTeam.short} ALIVE</span>
                </div>
              </div>
              <div className="rounded-2xl bg-black/40 border border-white/10 p-3">
                <div className="text-[9px] tracking-[0.24em] text-white/45">KNOCKOUTS BY P1</div>
                <div className="font-display text-2xl sm:text-3xl text-cyan-200">{hud.kos}</div>
                <div className="mt-1 text-[10px] tracking-widest text-white/55">
                  BEST COMBO <span className="text-gold">x{hud.bestCombo}</span> · {fmtTime(hud.time)}
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-center gap-2 text-[10px] sm:text-xs tracking-[0.18em] text-white/55">
              <TeamDot team={loserTeam} size="sm" />
              <span>
                {loserTeam.short} ELIMINATED · {hud.aliveA} vs {hud.aliveB} ON THE BOARD
              </span>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onRematch}
                className="flex-1 rounded-2xl px-5 py-3.5 font-display text-lg sm:text-xl tracking-[0.1em] text-[#04131c] transition-transform hover:scale-[1.03] active:scale-95"
                style={{
                  background: 'linear-gradient(100deg, #22e6ff 0%, #7dff6a 50%, #ffd166 100%)',
                  boxShadow: '0 0 26px rgba(34,230,255,0.5)',
                }}
              >
                REMATCH
              </button>
              <button
                type="button"
                onClick={onExit}
                className="flex-1 rounded-2xl px-5 py-3.5 font-display text-lg sm:text-xl tracking-[0.1em] text-white glass hover:bg-white/12 transition-transform hover:scale-[1.02] active:scale-95"
              >
                CHANGE ARENA / TEAMS
              </button>
            </div>
          </div>
        </div>
      )}

      {/* runtime error */}
      {hud.error && (
        <div className="pointer-events-auto absolute inset-x-0 bottom-24 z-50 flex justify-center px-4">
          <div className="glass-strong rounded-xl px-4 py-2 text-sm text-red-200 border border-red-400/50">{hud.error}</div>
        </div>
      )}
    </div>
  );
}
