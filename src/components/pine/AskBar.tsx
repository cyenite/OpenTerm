import { useState } from 'react';
import { pineNoteLimit } from '../../../shared/agent';
import { AgentMark } from '../ui/AgentMark';

interface AskBarProps {
  // The agent the script would go to; null when none is connected.
  agent: string | null;
  // What it is doing now; empty when it is not working.
  step: string;
  canAsk: boolean;
  // Whether nothing has been written yet, so there is a script to create and none to fix.
  isBlank: boolean;
  hasFindings: boolean;
  onAsk: (note: string) => void;
  onStop: () => void;
  onDescribe: () => void;
  onConnect: () => void;
}

export function AskBar({ agent, step, canAsk, isBlank, hasFindings, onAsk, onStop, onDescribe, onConnect }: AskBarProps) {
  const [note, setNote] = useState('');
  if (!agent) {
    return (
      <div className="pine-ask">
        <AgentMark size={16} />
        <span className="is-muted">Connect an AI agent to have scripts written and fixed for you.</span>
        <button type="button" className="tbtn tap" onClick={onConnect}>Connect an agent</button>
      </div>
    );
  }
  if (step) {
    return (
      <div className="pine-ask">
        <AgentMark size={16} />
        <span role="status">{agent}: {step}</span>
        <button type="button" className="tbtn tap" onClick={onStop}>Stop</button>
      </div>
    );
  }
  if (isBlank) {
    return (
      <div className="pine-ask">
        <AgentMark size={16} />
        <span className="is-muted">Describe an indicator and {agent} writes it.</span>
        <button type="button" className="tbtn tap" disabled={!canAsk} onClick={onDescribe}>Create with AI</button>
      </div>
    );
  }
  const isReady = canAsk && (hasFindings || !!note.trim());
  return (
    <form className="pine-ask" onSubmit={(event) => { event.preventDefault(); if (isReady) onAsk(note.trim()); }}>
      <AgentMark size={16} />
      <input type="text" value={note} maxLength={pineNoteLimit} aria-label="What to fix or change" placeholder={hasFindings ? 'Anything to add? (optional)' : 'What should change? Such as: it shows nothing, or add a second average'} onChange={(event) => setNote(event.target.value)} />
      <button type="submit" className="tbtn tap" disabled={!isReady} title={`Sends this script and its problems to ${agent}`}>{hasFindings ? 'Fix with AI' : 'Change with AI'}</button>
    </form>
  );
}
