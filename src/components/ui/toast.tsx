import { X, CheckCircle, AlertCircle, Info, AlertTriangle, Loader2 } from 'lucide-react';
import { useState, useEffect } from 'react';

export interface Toast {
  id: string;
  title?: string;
  description: string;
  type: 'success' | 'error' | 'info' | 'warning' | 'loading';
  duration?: number;
}

interface ToastProps {
  toast: Toast;
  onClose: (id: string) => void;
}

function ToastItem({ toast, onClose }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose(toast.id);
    }, toast.duration || 5000);

    return () => clearTimeout(timer);
  }, [toast, onClose]);

  const icons = {
    success: <CheckCircle className="w-5 h-5 text-green-500" />,
    error: <AlertCircle className="w-5 h-5 text-red-500" />,
    info: <Info className="w-5 h-5 text-blue-500" />,
    warning: <AlertTriangle className="w-5 h-5 text-orange-500" />,
    loading: <Loader2 className="w-5 h-5 animate-spin text-violet-500" />,
  };

  const colors = {
    success: 'border-l-4 border-green-500 bg-green-50',
    error: 'border-l-4 border-red-500 bg-red-50',
    info: 'border-l-4 border-blue-500 bg-blue-50',
    warning: 'border-l-4 border-orange-500 bg-orange-50',
    loading: 'border-l-4 border-violet-500 bg-violet-50',
  };

  return (
    <div
      className={`${colors[toast.type]} w-[calc(100vw-2rem)] max-w-md rounded-2xl border border-white/70 p-4 mb-3 flex items-start gap-3 animate-slide-in-right shadow-[0_18px_45px_rgba(15,23,42,0.16)] backdrop-blur`}
      role={toast.type === 'error' ? 'alert' : 'status'}
    >
      {icons[toast.type]}
      <div className="flex-1">
        {toast.title && (
          <h4 className="mb-1 text-sm font-semibold text-slate-900">{toast.title}</h4>
        )}
        <p className="text-sm leading-5 text-slate-700">{toast.description}</p>
      </div>
      <button
        onClick={() => onClose(toast.id)}
        className="rounded-full p-1 text-slate-400 transition-colors hover:bg-white/70 hover:text-slate-600"
        aria-label="Dismiss notification"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

interface ToastContainerProps {
  toasts: Toast[];
  onClose: (id: string) => void;
}

export function ToastContainer({ toasts, onClose }: ToastContainerProps) {
  return (
    <div className="fixed right-4 top-4 z-[100] space-y-2 sm:right-5 sm:top-5">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onClose={onClose} />
      ))}
    </div>
  );
}

// Hook for using toasts
let toastId = 0;
const listeners: Array<(toast: Toast) => void> = [];

export const toast = {
  success: (description: string, title?: string) => {
    const newToast: Toast = {
      id: `toast-${toastId++}`,
      type: 'success',
      description,
      title,
    };
    listeners.forEach((listener) => listener(newToast));
  },
  error: (description: string, title?: string) => {
    const newToast: Toast = {
      id: `toast-${toastId++}`,
      type: 'error',
      description,
      title,
    };
    listeners.forEach((listener) => listener(newToast));
  },
  info: (description: string, title?: string) => {
    const newToast: Toast = {
      id: `toast-${toastId++}`,
      type: 'info',
      description,
      title,
    };
    listeners.forEach((listener) => listener(newToast));
  },
  warning: (description: string, title?: string) => {
    const newToast: Toast = {
      id: `toast-${toastId++}`,
      type: 'warning',
      description,
      title,
    };
    listeners.forEach((listener) => listener(newToast));
  },
  loading: (description: string, title?: string) => {
    const newToast: Toast = {
      id: `toast-${toastId++}`,
      type: 'loading',
      description,
      title,
      duration: 8000,
    };
    listeners.forEach((listener) => listener(newToast));
  },
};

export function useToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const listener = (toast: Toast) => {
      setToasts((prev) => [...prev, toast]);
    };
    listeners.push(listener);
    return () => {
      const index = listeners.indexOf(listener);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    };
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return { toasts, removeToast };
}
