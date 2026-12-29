import { canSync } from '../sync';
import { BrandMark } from './BrandMark';
import { Icon, type IconName } from './Icon';

interface WelcomeScreenProps {
  readonly onSkip: () => void;
  readonly onStart: () => void;
  readonly onSignIn: () => void;
}

const points: readonly { icon: IconName; title: string; text: string }[] = [
  { icon: 'candles', title: 'Live charts', text: 'Forex, metals, indices, energy and crypto, updated as prices move.' },
  { icon: 'fx', title: 'Indicators', text: 'Moving averages, RSI, MACD and dozens more, on the price or in their own pane.' },
  { icon: 'eye', title: 'Analysis only', text: 'Charts and prices, with no trading and no broker account needed.' },
];

export function WelcomeScreen({ onSkip, onStart, onSignIn }: WelcomeScreenProps) {
  return (
    <main className="welcome">
      <BrandMark size={72} />
      <h1>OpenTerm Charts</h1>
      <p className="welcome-lead">Read the markets from your phone.</p>
      <ul className="welcome-points">
        {points.map((point) => (
          <li key={point.title}>
            <span className="welcome-icon"><Icon name={point.icon} size={20} /></span>
            <span><b>{point.title}</b><small>{point.text}</small></span>
          </li>
        ))}
      </ul>
      <button className="btn is-primary welcome-start tap" onClick={onStart}>Show me around</button>
      <button className="text-button welcome-skip tap" onClick={onSkip}>Go straight to the chart</button>
      {canSync && <button className="text-button welcome-sign-in tap" onClick={onSignIn}>I have an account. Sign in</button>}
    </main>
  );
}
