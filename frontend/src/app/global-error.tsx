'use client';

import { useEffect } from 'react';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Last-resort boundary: it *replaces* the root layout, so neither the i18n nor
 * the theme provider is mounted here and `globals.css` may not have loaded.
 * Everything is therefore inline and dependency-free — the goal is a readable
 * message, not a polished screen.
 */
export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily:
            'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
          background: '#f6f7fb',
          color: '#111827',
        }}
      >
        <div style={{ maxWidth: 420, padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>
            Une erreur est survenue
          </h1>
          <p style={{ margin: '0 0 20px', color: '#4b5563', fontSize: 14 }}>
            The application failed to start. Please try again.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              cursor: 'pointer',
              border: 'none',
              borderRadius: 8,
              padding: '10px 18px',
              fontSize: 14,
              color: '#fff',
              background: '#4f46e5',
            }}
          >
            Réessayer
          </button>
        </div>
      </body>
    </html>
  );
}
