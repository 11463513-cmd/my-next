import { useState } from 'react';
import type { MatchConfig } from './game/types';
import Match from './ui/Match';
import SetupScreen from './ui/SetupScreen';

const DEFAULT_CONFIG: MatchConfig = {
  arena: 'vice',
  teamA: 'vipers',
  teamB: 'united',
  difficulty: 'pro',
};

export default function App() {
  const [config, setConfig] = useState<MatchConfig>(DEFAULT_CONFIG);
  const [playing, setPlaying] = useState(false);
  const [runId, setRunId] = useState(0);

  if (!playing) {
    return (
      <SetupScreen
        initial={config}
        onChange={setConfig}
        onStart={(c) => {
          setConfig(c);
          setRunId((r) => r + 1);
          setPlaying(true);
        }}
      />
    );
  }

  return <Match key={runId} config={config} onExit={() => setPlaying(false)} />;
}
