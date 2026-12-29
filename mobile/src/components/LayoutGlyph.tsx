interface LayoutGlyphProps {
  readonly rows: number;
  readonly columns: number;
}

export function LayoutGlyph({ rows, columns }: LayoutGlyphProps) {
  return (
    <span className="layout-glyph" style={{ gridTemplate: `repeat(${rows}, 1fr) / repeat(${columns}, 1fr)` }} aria-hidden="true">
      {Array.from({ length: rows * columns }, (_, index) => <i key={index} />)}
    </span>
  );
}
