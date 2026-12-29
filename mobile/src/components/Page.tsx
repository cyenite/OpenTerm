import type { ReactNode } from 'react';

interface PageProps {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}

// One tab's screen, over the chart, which stays as it was underneath.
export function Page({ title, action, children }: PageProps) {
  return (
    <main className="page" aria-label={title}>
      <header className="page-head"><h1>{title}</h1>{action}</header>
      {children}
    </main>
  );
}
