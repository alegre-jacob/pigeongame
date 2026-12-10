export interface ToastMsg {
  id: number;
  text: string;
}

export function Toast({ toast }: { toast: ToastMsg | null }) {
  return (
    <div className="toast-layer" aria-live="polite">
      {toast && (
        <div key={toast.id} className="toast">
          {toast.text}
        </div>
      )}
    </div>
  );
}
