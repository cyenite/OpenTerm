import { pineNoteLimit } from '../../../shared/agent';
import { AgentMark } from '../ui/AgentMark';

interface BriefPanelProps {
  brief: string;
  // The agent that would write it; null when none is connected.
  agent: string | null;
  // What it is doing now; empty when it is not working.
  step: string;
  onStop: () => void;
  onWrite: () => void;
  onCancel: () => void;
  onChange: (brief: string) => void;
  onConnect: () => void;
}

const example = 'Such as: a 20 and a 50 EMA on the price, an up arrow where the 20 crosses above the 50, a down arrow where it crosses below, and the background shaded while RSI is over 70.';

// Where a new script starts from a description instead of code.
export function BriefPanel({ brief, agent, step, onStop, onWrite, onCancel, onChange, onConnect }: BriefPanelProps) {
  const isReady = !!agent && !step && !!brief.trim();
  return (
    <form className="pine-brief" onSubmit={(event) => { event.preventDefault(); if (isReady) onWrite(); }}>
      <label htmlFor="pine-brief-text"><b>What should the indicator show?</b></label>
      <textarea
        id="pine-brief-text"
        className="scroll"
        autoFocus
        value={brief}
        readOnly={!!step}
        maxLength={pineNoteLimit}
        placeholder={example}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (isReady) onWrite();
        }}
      />
      <div className="pine-ask">
        <AgentMark size={16} />
        <span className={step ? undefined : 'is-muted'} role="status">{!agent ? 'Connect an AI agent to have scripts written for you.' : step ? `${agent}: ${step}` : `${agent} writes it, and it is checked here before you use it.`}</span>
        {step
          ? <button type="button" onClick={onStop}>Stop</button>
          : <>
            <button type="button" onClick={onCancel}>Write the code myself</button>
            {agent
              ? <button type="submit" className="is-primary" title="Ctrl+Enter" disabled={!isReady}>Write it</button>
              : <button type="button" className="is-primary" onClick={onConnect}>Connect an agent</button>}
          </>}
      </div>
    </form>
  );
}
