import { useState, type FormEvent } from 'react';

interface NameFieldProps {
  readonly label: string;
  readonly value?: string;
  readonly button: string;
  readonly placeholder?: string;
  // Throws with what to tell the person when the name cannot be used.
  readonly onSave: (name: string) => void;
  readonly onCancel?: () => void;
}

// One name to type and a button that keeps it.
export function NameField({ label, value = '', button, placeholder, onSave, onCancel }: NameFieldProps) {
  const [name, setName] = useState(value);
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    try {
      onSave(name);
      setName('');
    } catch (failure) {
      setError((failure as Error).message);
    }
  };

  return (
    <form className="name-form" onSubmit={submit}>
      <input className="note-field" aria-label={label} aria-invalid={!!error} placeholder={placeholder ?? label} maxLength={64} autoFocus={!!onCancel} value={name} onChange={(event) => { setName(event.target.value); setError(''); }} />
      <button className="text-button tap" type="submit">{button}</button>
      {onCancel && <button className="text-button is-quiet tap" type="button" onClick={onCancel}>Cancel</button>}
      {error && <p className="field-error">{error}</p>}
    </form>
  );
}
