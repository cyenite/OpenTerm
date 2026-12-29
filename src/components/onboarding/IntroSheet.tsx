import type { ReactNode } from 'react';
import { isWeb } from '../../lib/platform';
import { dismissIntro, startTour } from '../../lib/onboarding';
import { useStore } from '../../lib/store';
import { workspace } from '../../lib/workspace';
import { AgentMark } from '../ui/AgentMark';
import { Glyph } from '../ui/Glyph';
import { BrandMark } from './BrandMark';
import { OnboardingSheet } from './OnboardingSheet';

interface IntroPointProps {
  icon: ReactNode;
  text: string;
  title: string;
}

function IntroPoint({ icon, text, title }: IntroPointProps) {
  return (
    <li className="onb-point">
      <span className="onb-point-icon" aria-hidden>{icon}</span>
      <span className="onb-point-text"><b>{title}</b><span>{text}</span></span>
    </li>
  );
}

// Shown once, the first time the app opens: what OpenTerm is in one breath, and the offer of a
// one-minute tour. Declining is as easy as accepting. Without a trading account it says nothing
// about trading, since none of that is on screen.
export function IntroSheet() {
  const hasTradingAccount = useStore(workspace, (state) => state.hasTradingAccount);
  return (
    <OnboardingSheet title={isWeb ? 'Welcome to OpenTerm Charts' : 'Welcome to OpenTerm'} titleId="onb-intro-title" onEscape={dismissIntro}>
      <div className="onb-brand" aria-hidden><BrandMark size={46} /></div>
      <p className="onb-lead">{hasTradingAccount ? 'A trading terminal built around the chart.' : 'Charts and analysis, built around the chart.'}{isWeb ? ' Two things it does:' : ' Three things it does:'}</p>
      <ul className="onb-points">
        {hasTradingAccount
          ? <IntroPoint icon={<Glyph name="candles" size={17} />} title="Trade from the chart" text="Place orders, then drag stops and targets where you see them." />
          : <IntroPoint icon={<Glyph name="candles" size={17} />} title="Chart any market" text="Live prices and history from the OpenTerm Feed and Hyperliquid, with no account needed." />}
        <IntroPoint icon={<Glyph name="pencil" size={17} />} title="Analyse, draw and replay" text="Indicators, drawing tools and bar-by-bar replay on any timeframe." />
        {!isWeb && <IntroPoint icon={<AgentMark size={19} />} title="Ask the agent" text="It reads the chart, marks levels and backtests your rules." />}
      </ul>
      <div className="onb-acts">
        <button type="button" className="tap onb-go" data-autofocus onClick={startTour}>
          <span>Take the tour</span>
          <span className="onb-go-note">About a minute</span>
        </button>
        <button type="button" className="pill tap onb-skip" onClick={dismissIntro}>Skip for now</button>
      </div>
      <p className="onb-note">You can replay it any time from {isWeb ? 'the menu at the top left' : 'Settings, About'}.</p>
    </OnboardingSheet>
  );
}
