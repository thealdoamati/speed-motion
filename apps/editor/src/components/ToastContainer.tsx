import React, { useEffect } from 'react';
import type { ToastItem } from '../types/motion';
import type { EditorAction } from '../state/editorReducer';

interface ToastContainerProps {
  toasts: ToastItem[];
  dispatch: React.Dispatch<EditorAction>;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  dispatch,
}) => {
  useEffect(() => {
    if (toasts.length === 0) return;
    const timers = toasts.map((toast) =>
      window.setTimeout(() => {
        dispatch({ type: 'REMOVE_TOAST', id: toast.id });
      }, 3000),
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [toasts, dispatch]);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className="toast-item ui-popover-enter">
          <span className="toast-msg">{toast.message}</span>
          {toast.detail && <span className="toast-detail">{toast.detail}</span>}
        </div>
      ))}
    </div>
  );
};
