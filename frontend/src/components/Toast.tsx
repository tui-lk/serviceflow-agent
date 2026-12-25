export interface ToastItem {
  id: number;
  message: string;
  tone?: 'default' | 'success' | 'error';
}

export function ToastContainer({ items }: { items: ToastItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="toast-container" aria-live="polite">
      {items.map((item) => (
        <div
          key={item.id}
          className={`toast ${item.tone === 'success' ? 'toast-success' : item.tone === 'error' ? 'toast-error' : ''}`}
          role="status"
        >
          {item.message}
        </div>
      ))}
    </div>
  );
}
