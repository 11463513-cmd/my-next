import { useMemo } from 'react';
import { ARENAS, DIFFICULTIES, TEAMS, arenaById, teamById } from '../game/data';
import type { ArenaId, MatchConfig, TeamDef } from '../game/types';

interface Props {
  initial: MatchConfig;
  onChange: (c: MatchConfig) => void;
  onStart: (c: MatchConfig) => void;
}

function TeamBadge({ team, size = 44 }: { team: TeamDef; size?: number }) {
  return (
    <span
      className="inline-grid place-items-center rounded-full font-display shrink-0 shadow-[0_2px_10px_rgba(0,0,0,0.5)]"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(140deg, ${team.jersey} 0%, ${team.jersey} 55%, ${team.jerseyAlt} 55%, ${team.jerseyAlt} 100%)`,
        color: '#fff',
        border: `2px solid ${team.accent}`,
        fontSize: size * 0.34,
        textShadow: '0 1px 2px rgba(0,0,0,0.85)',
      }}
    >
      {team.emblem}
    </span>
  );
}

function StatBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 text-[11px] tracking-widest text-white/55 font-hud">{label}</span>
      <div className="h-1.5 flex-1 rounded-full bg-white/10 overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${value * 10}%`, background: color }} />
      </div>
      <span className="w-5 text-right text-[11px] font-display text-white/80">{value}</span>
    </div>
  );
}

function TeamPicker({
  title,
  accentText,
  selectedId,
  otherId,
  onPick,
  team,
}: {
  title: string;
  accentText: string;
  selectedId: string;
  otherId: string;
  onPick: (id: string) => void;
  team: TeamDef;
}) {
  return (
    <div className="glass rounded-2xl p-3 sm:p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg sm:text-xl tracking-wide" style={{ color: accentText }}>
          {title}
        </h3>
        <span className="text-[10px] sm:text-xs tracking-widest text-white/45 font-hud">PICK 1 OF 12 CLUBS</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2">
        {TEAMS.map((t) => {
          const sel = t.id === selectedId;
          const rival = t.id === otherId;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onPick(t.id)}
              title={t.name}
              className={`relative flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-all duration-150 border ${
                sel
                  ? 'bg-white/12 border-cyan-300 shadow-[0_0_18px_rgba(34,230,255,0.35)] scale-[1.02]'
                  : rival
                    ? 'bg-white/3 border-white/8 opacity-55 hover:opacity-80'
                    : 'bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/25'
              }`}
            >
              <TeamBadge team={t} size={30} />
              <span className="min-w-0 leading-tight">
                <span className="block font-hud font-bold text-[12px] sm:text-[13px] tracking-wide truncate">{t.short}</span>
                <span className="block font-hud text-[9px] sm:text-[10px] text-white/50 truncate">{t.name}</span>
              </span>
              {sel && (
                <span className="absolute -top-1.5 -right-1.5 grid place-items-center w-4 h-4 rounded-full bg-cyan-300 text-[#04131c] text-[9px] font-display">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="rounded-xl bg-black/35 border border-white/8 p-3 flex items-center gap-3">
        <TeamBadge team={team} size={52} />
        <div className="flex-1 min-w-0">
          <div className="font-display text-base sm:text-lg truncate">{team.name}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 mt-1.5">
            <StatBar label="POWER" value={team.power} color="#ff5470" />
            <StatBar label="SPEED" value={team.speed} color="#22e6ff" />
            <StatBar label="TOUGH" value={team.toughness} color="#ffd166" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SetupScreen({ initial, onChange, onStart }: Props) {
  const cfg = initial;
  const arena = useMemo(() => arenaById(cfg.arena), [cfg.arena]);
  const teamA = useMemo(() => teamById(cfg.teamA), [cfg.teamA]);
  const teamB = useMemo(() => teamById(cfg.teamB), [cfg.teamB]);

  const setArena = (arenaId: ArenaId) => onChange({ ...cfg, arena: arenaId });
  const setTeamA = (id: string) => {
    if (id === cfg.teamB) onChange({ ...cfg, teamA: id, teamB: cfg.teamA });
    else onChange({ ...cfg, teamA: id });
  };
  const setTeamB = (id: string) => {
    if (id === cfg.teamA) onChange({ ...cfg, teamB: id, teamA: cfg.teamB });
    else onChange({ ...cfg, teamB: id });
  };

  return (
    <div className="fixed inset-0 overflow-y-auto scrollbar-none" style={{ background: '#05060f' }}>
      {/* arena-driven backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-70 transition-all duration-700"
        style={{ background: arena.uiGradient }}
      />
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(120% 80% at 50% 0%, rgba(5,6,15,0.25) 0%, rgba(5,6,15,0.82) 55%, rgba(5,6,15,0.98) 100%)',
        }}
      />
      <div className="pointer-events-none fixed inset-0 grain" />

      <div className="relative mx-auto max-w-6xl px-3 sm:px-6 py-5 sm:py-8 flex flex-col gap-5 sm:gap-7">
        {/* ---------- Title block ---------- */}
        <header className="text-center select-none">
          <div className="inline-flex items-center gap-2 rounded-full glass px-3 py-1 text-[10px] sm:text-xs tracking-[0.3em] text-cyan-200/90 font-hud">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-hot animate-pulse" />
            BROADCAST FOOTBALL × STREET-FIGHT CHAOS
          </div>
          <h1 className="mt-3 leading-[0.86]">
            <span className="block font-display text-[clamp(34px,7vw,74px)] text-white text-stroke tracking-tight">
              FC 27
            </span>
            <span
              className="block font-display text-[clamp(30px,6.2vw,66px)] tracking-tight animate-holo-shift"
              style={{
                backgroundImage: 'linear-gradient(90deg, #22e6ff, #ff2d7a, #ffd166, #22e6ff)',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                filter: 'drop-shadow(0 4px 18px rgba(255,45,122,0.35))',
              }}
            >
              GRAND THEFT BRAWL
            </span>
            <span className="mt-1 inline-flex items-center gap-2">
              <span className="h-px w-10 sm:w-24 bg-gradient-to-r from-transparent to-cyan-300/70" />
              <span className="font-display text-[clamp(16px,2.6vw,26px)] text-gold tracking-[0.35em]">8K</span>
              <span className="h-px w-10 sm:w-24 bg-gradient-to-l from-transparent to-cyan-300/70" />
            </span>
          </h1>
          <p className="mt-3 mx-auto max-w-2xl font-hud text-sm sm:text-base text-white/70 leading-snug">
            11 vs 11. <span className="text-cyan-200 font-bold">6 seconds of football.</span> Then the sirens blare,{' '}
            <span className="text-hot font-bold">BOTH TEAMS FORGET THE BALL</span> — and it&apos;s a 22-player no-rules
            wrestling war until one team is left standing.
          </p>
        </header>

        {/* ---------- 1. Arena ---------- */}
        <section>
          <SectionTitle index="01" title="SELECT STADIUM ARENA" hint={`${ARENAS.length} VENUES · LIGHTS · TURF · ATMOSPHERE`} />
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
            {ARENAS.map((a) => {
              const sel = a.id === cfg.arena;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setArena(a.id)}
                  className={`group relative overflow-hidden rounded-2xl text-left p-3.5 sm:p-4 h-[104px] sm:h-[118px] border transition-all duration-200 ${
                    sel
                      ? 'border-cyan-300 scale-[1.015] shadow-[0_0_28px_rgba(34,230,255,0.35)]'
                      : 'border-white/12 hover:border-white/40 hover:scale-[1.01]'
                  }`}
                >
                  <span
                    className="absolute inset-0 transition-transform duration-500 group-hover:scale-110"
                    style={{ background: a.uiGradient }}
                  />
                  <span
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(4,6,18,0.08) 0%, rgba(4,6,18,0.55) 55%, rgba(4,6,18,0.92) 100%)',
                    }}
                  />
                  <span className="relative flex flex-col justify-between h-full">
                    <span className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2 py-0.5 text-[9px] sm:text-[10px] tracking-[0.2em] text-white/80 font-hud">
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ background: a.neon[0], boxShadow: `0 0 8px ${a.neon[0]}` }}
                        />
                        {a.weather}
                      </span>
                      {sel && (
                        <span className="rounded-full bg-cyan-300 text-[#04131c] px-2 py-0.5 text-[9px] font-display tracking-widest">
                          SELECTED
                        </span>
                      )}
                    </span>
                    <span>
                      <span className="block font-display text-base sm:text-lg leading-tight text-white text-stroke">
                        {a.name}
                      </span>
                      <span className="block mt-0.5 font-hud text-[11px] sm:text-xs text-white/65 leading-tight">
                        {a.tagline}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* ---------- 2. Teams ---------- */}
        <section>
          <SectionTitle index="02" title="CHOOSE YOUR CLUBS" hint="12 TEAMS · CUSTOM KITS · STATS" />
          <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-3">
            <TeamPicker
              title="YOUR TEAM · P1"
              accentText="#22e6ff"
              selectedId={cfg.teamA}
              otherId={cfg.teamB}
              onPick={setTeamA}
              team={teamA}
            />
            <TeamPicker
              title="RIVAL TEAM · CPU"
              accentText="#ff5470"
              selectedId={cfg.teamB}
              otherId={cfg.teamA}
              onPick={setTeamB}
              team={teamB}
            />
          </div>
        </section>

        {/* ---------- 3. Difficulty ---------- */}
        <section>
          <SectionTitle index="03" title="DIFFICULTY TIER" hint="AI SPEED · DAMAGE · AGGRESSION" />
          <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {DIFFICULTIES.map((d, i) => {
              const sel = d.id === cfg.difficulty;
              const tones = ['#7dff6a', '#22e6ff', '#ffb347', '#ff2d7a'];
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onChange({ ...cfg, difficulty: d.id })}
                  className={`relative rounded-2xl p-3 sm:p-4 text-left border transition-all duration-150 ${
                    sel ? 'glass-strong scale-[1.02]' : 'glass hover:bg-white/8 opacity-80 hover:opacity-100'
                  }`}
                  style={sel ? { borderColor: tones[i], boxShadow: `0 0 24px ${tones[i]}55` } : { borderColor: 'rgba(255,255,255,0.12)' }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-base sm:text-xl tracking-wide" style={{ color: sel ? tones[i] : '#fff' }}>
                      {d.name}
                    </span>
                    <span className="text-[9px] tracking-widest text-white/40 font-display">TIER {i + 1}</span>
                  </div>
                  <p className="mt-1 font-hud text-[11px] sm:text-xs text-white/60 leading-snug">{d.desc}</p>
                  <div className="mt-2.5 flex items-center gap-1">
                    {[0, 1, 2, 3].map((k) => (
                      <span
                        key={k}
                        className="h-1 flex-1 rounded-full"
                        style={{ background: k <= i ? tones[i] : 'rgba(255,255,255,0.12)' }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* ---------- Start ---------- */}
        <section className="glass-strong rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <TeamBadge team={teamA} size={46} />
            <div className="text-center shrink-0">
              <div className="font-display text-lg leading-none text-cyan-200">VS</div>
              <div className="font-hud text-[9px] tracking-widest text-white/45">11 v 11</div>
            </div>
            <TeamBadge team={teamB} size={46} />
            <div className="min-w-0 pl-1">
              <div className="font-display text-sm sm:text-base truncate">
                {teamA.short} <span className="text-white/40">vs</span> {teamB.short}
              </div>
              <div className="font-hud text-[11px] sm:text-xs text-white/55 truncate">
                {arena.name} · {DIFFICULTIES.find((d) => d.id === cfg.difficulty)?.name}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              // unlock WebAudio inside the user gesture
              try {
                const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (AC) {
                  const ctx = new AC();
                  void ctx.resume();
                  setTimeout(() => void ctx.close(), 200);
                }
              } catch {
                /* ignore */
              }
              onStart(cfg);
            }}
            className="relative overflow-hidden rounded-2xl px-6 sm:px-10 py-4 font-display text-xl sm:text-2xl tracking-[0.12em] text-[#04131c] transition-transform duration-100 hover:scale-[1.03] active:scale-[0.97] shrink-0"
            style={{
              background: 'linear-gradient(100deg, #22e6ff 0%, #7dff6a 45%, #ffd166 100%)',
              boxShadow: '0 0 34px rgba(34,230,255,0.55), 0 10px 30px rgba(0,0,0,0.5)',
            }}
          >
            <span className="relative flex items-center justify-center gap-2">
              ENTER THE BRAWL <span className="text-[#04131c]/70">▸</span>
            </span>
          </button>
        </section>

        {/* ---------- How it works / controls ---------- */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-6">
          <div className="glass rounded-2xl p-4">
            <h4 className="font-display text-sm tracking-[0.2em] text-gold">HOW THE BRAWL WORKS</h4>
            <ul className="mt-2 space-y-1.5 font-hud text-[12px] sm:text-sm text-white/70 leading-snug">
              <li>
                <span className="text-cyan-200 font-bold">KICKOFF (6s):</span> sprint to the ball like a real match.
              </li>
              <li>
                <span className="text-hot font-bold">SIRENS + &ldquo;FORGET THE BALL - FIGHT!&rdquo;:</span> everyone ignores
                the ball and charges the nearest enemy.
              </li>
              <li>
                <span className="text-gold font-bold">LAST TEAM STANDING:</span> no goals, no fouls, no cards — knock out
                all 11 of theirs to win.
              </li>
              <li>
                Land hits to charge the <span className="text-gold font-bold">FINISHER (100%)</span> and unleash an RKO /
                Tombstone shockwave.
              </li>
            </ul>
          </div>
          <div className="glass rounded-2xl p-4">
            <h4 className="font-display text-sm tracking-[0.2em] text-cyan-200">CONTROLS</h4>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 font-hud text-[12px] sm:text-sm text-white/70">
              <ControlRow keys="W A S D" label="Move (camera relative)" />
              <ControlRow keys="SHIFT" label="Sprint" />
              <ControlRow keys="MOUSE DRAG" label="Orbit / look camera" />
              <ControlRow keys="J" label="Punch combo / haymaker" />
              <ControlRow keys="K" label="Kick / running dropkick" />
              <ControlRow keys="L" label="Wrestling slam / suplex" />
              <ControlRow keys="SPACE" label="Jump · climb post · aerial dive" />
              <ControlRow keys="B (hold)" label="Block / parry" />
              <ControlRow keys="F" label="Finisher (when 100%)" />
              <ControlRow keys="C · Q · M" label="Camera · Switch player · Mute" />
            </div>
            <p className="mt-2 font-hud text-[11px] text-white/45">
              Touch & iPad: use the on-screen joystick and the six glass action buttons.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function SectionTitle({ index, title, hint }: { index: string; title: string; hint: string }) {
  return (
    <div className="flex items-end justify-between gap-2 border-b border-white/10 pb-1.5">
      <h2 className="font-display text-lg sm:text-2xl tracking-wide flex items-center gap-2">
        <span className="text-cyan-300/90 text-sm sm:text-base font-display">{index}</span>
        <span className="text-white text-stroke">{title}</span>
      </h2>
      <span className="hidden sm:block text-[10px] tracking-[0.22em] text-white/40 font-hud pb-0.5">{hint}</span>
    </div>
  );
}

function ControlRow({ keys, label }: { keys: string; label: string }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className="shrink-0 rounded-md bg-white/10 border border-white/15 px-1.5 py-0.5 font-hud font-bold text-[10px] sm:text-[11px] tracking-wider text-cyan-100">
        {keys}
      </span>
      <span className="truncate">{label}</span>
    </div>
  );
}
