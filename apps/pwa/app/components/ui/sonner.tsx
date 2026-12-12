import { Toaster as Sonner, type ToasterProps } from 'sonner';

/**
 * How long a toast stays, in milliseconds. A failure stays longer: it often says what to fix.
 * Both durations are paused while the pointer is over the toast.
 */
export const TOAST_DURATION = { success: 4000, error: 8000 } as const;

/**
 * The toasts of the app. Mounted once in the root layout. Each status takes the colours of the
 * matching `Alert` variant, so the light and dark themes keep working.
 */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-right"
      closeButton
      richColors
      duration={TOAST_DURATION.success}
      containerAriaLabel="Notifications"
      toastOptions={{ closeButtonAriaLabel: 'Fermer la notification' }}
      style={
        {
          '--normal-bg': 'var(--card)',
          '--normal-text': 'var(--card-foreground)',
          '--normal-border': 'var(--border)',
          '--success-bg': 'var(--card)',
          '--success-text': 'var(--success-text)',
          '--success-border': 'var(--success)',
          '--error-bg': 'var(--card)',
          '--error-text': 'var(--destructive)',
          '--error-border': 'var(--destructive)',
          '--info-bg': 'var(--card)',
          '--info-text': 'var(--info-text)',
          '--info-border': 'var(--info)',
          '--warning-bg': 'var(--card)',
          '--warning-text': 'var(--warning-text)',
          '--warning-border': 'var(--warning)',
          '--border-radius': 'var(--radius)',
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
