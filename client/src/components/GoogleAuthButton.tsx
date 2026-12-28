import { useEffect, useRef, useState } from 'react';
import { Alert } from './ui';

const GOOGLE_CLIENT_ID = (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID || '';

interface GoogleAuthButtonProps {
  onCredential: (credential: string) => void | Promise<void>;
  busy?: boolean;
  text?: 'continue_with' | 'signup_with';
  className?: string;
}

let scriptPromise: Promise<void> | null = null;

function loadGoogleScript(): Promise<void> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    if ((window as any).google?.accounts?.id) {
      resolve();
      return;
    }
    const existing = document.getElementById('google-gis-script');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('load failed')));
      return;
    }
    const script = document.createElement('script');
    script.id = 'google-gis-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('load failed'));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export default function GoogleAuthButton({ onCredential, busy = false, text = 'continue_with', className }: GoogleAuthButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onCredential);
  const awaitingRef = useRef(false);
  const completedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [scriptError, setScriptError] = useState('');
  const [cancelled, setCancelled] = useState('');

  callbackRef.current = onCredential;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelledEffect = false;
    loadGoogleScript()
      .then(() => {
        if (!cancelledEffect) setReady(true);
      })
      .catch(() => {
        if (!cancelledEffect) setScriptError('Google Sign-In could not be loaded. Check your connection and try again.');
      });
    return () => {
      cancelledEffect = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || !GOOGLE_CLIENT_ID || !containerRef.current) return;
    const g = (window as any).google;
    if (!g?.accounts?.id) return;

    const render = () => {
      const container = containerRef.current;
      if (!container) return;
      const available = Math.floor(container.parentElement?.clientWidth || window.innerWidth - 80);
      const width = Math.max(200, Math.min(360, available));
      container.innerHTML = '';
      g.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response: { credential?: string }) => {
          completedRef.current = true;
          setCancelled('');
          if (!response?.credential) {
            setCancelled('Google sign-in did not return a credential. Please try again.');
            awaitingRef.current = false;
            return;
          }
          try {
            await callbackRef.current(response.credential);
          } catch {
            // The parent component displays the API error.
          } finally {
            awaitingRef.current = false;
          }
        },
        error_callback: () => {
          completedRef.current = true;
          awaitingRef.current = false;
          setCancelled('Google sign-in was cancelled or the Google window was closed. You can try again.');
        },
      });
      g.accounts.id.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text,
        shape: 'rectangular',
        width,
      });
    };

    render();
    window.addEventListener('resize', render);
    return () => window.removeEventListener('resize', render);
  }, [ready, text]);

  // Detect a closed/cancelled popup even when GIS does not call error_callback.
  useEffect(() => {
    if (!ready) return;
    const onWindowFocus = () => {
      if (!awaitingRef.current) return;
      window.setTimeout(() => {
        if (awaitingRef.current && !completedRef.current) {
          awaitingRef.current = false;
          setCancelled('Google sign-in was cancelled or the Google window was closed. You can try again.');
        }
      }, 900);
    };
    window.addEventListener('focus', onWindowFocus);
    return () => window.removeEventListener('focus', onWindowFocus);
  }, [ready]);

  if (!GOOGLE_CLIENT_ID) {
    return <p className="text-center text-xs text-slate-400">Google sign-in is not configured.</p>;
  }

  return (
    <div className={className}>
      {scriptError && <Alert tone="error">{scriptError}</Alert>}
      {cancelled && <Alert tone="warning">{cancelled}</Alert>}
      {busy ? (
        <div className="text-center text-sm text-slate-500">Signing in with Google…</div>
      ) : (
        <div
          className="flex justify-center"
          onClickCapture={() => {
            awaitingRef.current = true;
            completedRef.current = false;
            setCancelled('');
          }}
        >
          <div ref={containerRef} />
          {!ready && <div className="text-sm text-slate-500">Loading Google Sign-In…</div>}
        </div>
      )}
    </div>
  );
}