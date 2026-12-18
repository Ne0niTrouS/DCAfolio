import { screen } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { ProtectedRoute } from '@/features/auth/ProtectedRoute';
import { createAuthValue, renderWithAuth } from '@/test/auth-harness';

function LoginProbe() {
  const location = useLocation();
  return <p>from: {(location.state as { from?: string } | null)?.from}</p>;
}

describe('ProtectedRoute', () => {
  it('keeps the query string, so a consent link survives signing in', () => {
    renderWithAuth(
      <Routes>
        <Route path="/login" element={<LoginProbe />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/oauth/consent" element={<p>consent</p>} />
        </Route>
      </Routes>,
      {
        auth: createAuthValue({ status: 'unauthenticated' }),
        initialEntries: ['/oauth/consent?authorization_id=abc'],
      },
    );

    expect(screen.getByText('from: /oauth/consent?authorization_id=abc')).toBeInTheDocument();
  });
});
