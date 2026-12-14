export interface FilterCard<K extends string> {
  key: K;
  label: string;
  count: number;
  tone?: 'danger' | 'warn';
}

/** Hàng ô đếm trên đầu trang: bấm một ô để lọc, bấm lại để bỏ lọc. */
export function FilterCards<K extends string>({ cards, value, onChange }: { cards: FilterCard<K>[]; value: K | null; onChange: (next: K | null) => void }) {
  return (
    <div className="stock-cards">
      {cards.map((card) => (
        <button
          key={card.key}
          type="button"
          className={card.tone ? `stock-card stock-card-${card.tone}` : 'stock-card'}
          aria-pressed={value === card.key}
          onClick={() => onChange(value === card.key ? null : card.key)}
        >
          <span>{card.label}</span>
          <strong>{card.count}</strong>
        </button>
      ))}
    </div>
  );
}
