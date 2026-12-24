import { openDialog } from '../lib/workspace';

interface SyntheticOfferProps {
  query: string;
  onOpen: () => void;
}

const isFormula = (query: string) => /[A-Za-z]/.test(query) && /[+*/^()]|\s-\s/.test(query);

// Under a symbol search with no match: what was typed may be meant as a formula.
export function SyntheticOffer({ query, onOpen }: SyntheticOfferProps) {
  const formula = isFormula(query) ? query.trim() : undefined;
  return (
    <button type="button" className="tap synthetic-offer" onClick={() => { onOpen(); openDialog({ kind: 'synthetics', ...(formula ? { formula } : {}) }); }}>
      {formula ? `Make a symbol from ${formula}` : 'Make a symbol from a formula'}
    </button>
  );
}
