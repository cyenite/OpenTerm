import { useEffect, useState } from 'react';
import type { NotificationTarget } from '../../../shared/automation';
import { notificationEvents, notificationKinds } from '../../../shared/automation';
import { automation, refreshAutomation } from '../../lib/automation';
import { Callout, EmptyState, SelectField, Switch, TextField } from './Controls';

export type ChannelStart = Pick<NotificationTarget, 'kind' | 'name' | 'events'>;

interface NotificationsEditorProps {
  lead: string;
  targets: NotificationTarget[];
  newChannel: ChannelStart;
}

// The channels that messages from OpenTerm go to, each with the events it asks for. They are the same
// channels wherever they are edited.
export function NotificationsEditor({ lead, targets: initial, newChannel }: NotificationsEditorProps) {
  const [targets, setTargets] = useState(initial);
  const [message, setMessage] = useState<{ text: string; isBad: boolean } | null>(null);
  useEffect(() => setTargets(initial), [initial]);
  const update = (id: string, patch: Partial<NotificationTarget>) => setTargets(targets.map((target) => target.id === id ? { ...target, ...patch } : target));
  return (
    <div className="wstack wrise">
      <p className="wsec-lead">{lead}</p>
      {message && <Callout tone={message.isBad ? 'bad' : 'good'} title={message.isBad ? 'Not sent.' : 'Done.'}>{message.text}</Callout>}
      {!targets.length && <div className="fgroup"><EmptyState title="No notification channels" detail="Add Discord, Slack, Telegram or any HTTPS address." /></div>}
      {targets.map((target) => (
        <div className="fgroup" key={target.id}>
          <Switch label={target.name || 'Channel'} hint={notificationKinds.find((kind) => kind.key === target.kind)?.label} isOn={target.isEnabled} onChange={(isEnabled) => update(target.id, { isEnabled })} />
          <TextField label="Name" value={target.name} onChange={(name) => update(target.id, { name })} />
          <SelectField label="Kind" value={target.kind} options={notificationKinds} onChange={(kind) => update(target.id, { kind })} />
          <TextField label={target.kind === 'telegram' ? 'Bot token' : 'Webhook URL'} value={target.url} isSecret={target.kind === 'telegram'} isMonospace placeholder={target.kind === 'telegram' ? '123456:ABC…' : 'https://'} onChange={(url) => update(target.id, { url: url.trim() })} />
          {target.kind === 'telegram' && <TextField label="Chat id" value={target.chatId} placeholder="-1001234567890" onChange={(chatId) => update(target.id, { chatId: chatId.trim() })} />}
          <div className="frow is-stacked" role="group" aria-label="Events">
            <span className="frow-text"><span className="frow-label">Events</span></span>
            <div className="wchips">
              {notificationEvents.map((event) => (
                <button key={event.key} type="button" className={`chip tap wchip${target.events.includes(event.key) ? ' is-on' : ''}`} aria-pressed={target.events.includes(event.key)} onClick={() => update(target.id, { events: target.events.includes(event.key) ? target.events.filter((item) => item !== event.key) : [...target.events, event.key] })}>{event.label}</button>
              ))}
            </div>
          </div>
          <div className="frow wrow-actions">
            <button type="button" className="pill tap" onClick={() => automation.request('notifications.test', target).then((isSent) => setMessage({ text: isSent ? `Test sent to ${target.name}` : `${target.name} did not accept the test`, isBad: !isSent })).catch((error: Error) => setMessage({ text: error.message, isBad: true }))}>Send test</button>
            <span className="wgrow" />
            <button type="button" className="pill tap is-danger" onClick={() => setTargets(targets.filter((item) => item.id !== target.id))}>Remove</button>
          </div>
        </div>
      ))}
      <div className="wsec-foot is-end">
        <button type="button" className="pill tap" onClick={() => setTargets([...targets, { ...newChannel, id: crypto.randomUUID(), url: '', chatId: '', isEnabled: true }])}>Add channel</button>
        <button type="button" className="pill is-primary tap" onClick={() => automation.request('notifications.save', targets).then(() => { setMessage({ text: 'Notification channels saved.', isBad: false }); return refreshAutomation(); }).catch((error: Error) => setMessage({ text: error.message, isBad: true }))}>Save channels</button>
      </div>
    </div>
  );
}
