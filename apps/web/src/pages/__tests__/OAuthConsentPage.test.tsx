import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createAuthValue, renderWithAuth } from '@/test/auth-harness';
import { phrase } from '@/test/i18n-harness';

const oauth = vi.hoisted(() => ({
  getAuthorizationDetails: vi.fn(),
  approveAuthorization: vi.fn(),
  denyAuthorization: vi.fn(),
}));
const browser = vi.hoisted(() => ({ leavePage: vi.fn() }));

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { oauth } } }));
vi.mock('@/lib/browser', () => browser);

const { OAuthConsentPage } = await import('@/pages/OAuthConsentPage');

const DETAILS = {
  authorization_id: 'auth-1',
  redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
  client: { id: 'client-1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' },
  user: { id: 'owner', email: 'owner@example.com' },
  scope: 'openid email',
};

function renderAt(path: string) {
  return renderWithAuth(<OAuthConsentPage />, {
    auth: createAuthValue({ status: 'authenticated' }),
    initialEntries: [path],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  oauth.getAuthorizationDetails.mockResolvedValue({ data: DETAILS, error: null });
  oauth.approveAuthorization.mockResolvedValue({
    data: { redirect_url: 'https://claude.ai/api/mcp/auth_callback?code=c&state=s' },
    error: null,
  });
  oauth.denyAuthorization.mockResolvedValue({
    data: { redirect_url: 'https://claude.ai/api/mcp/auth_callback?error=access_denied' },
    error: null,
  });
});

describe('OAuthConsentPage', () => {
  it('names the app asking and says the access is read-only', async () => {
    renderAt('/oauth/consent?authorization_id=auth-1');

    expect(
      await screen.findByText(phrase('oauth.request', { client: 'Claude' })),
    ).toBeInTheDocument();
    expect(screen.getByText(phrase('oauth.readOnly'))).toBeInTheDocument();
    expect(oauth.getAuthorizationDetails).toHaveBeenCalledWith('auth-1');
  });

  it('approves and sends the browser back to the app', async () => {
    renderAt('/oauth/consent?authorization_id=auth-1');

    await userEvent.click(await screen.findByRole('button', { name: phrase('oauth.approve') }));

    expect(oauth.approveAuthorization).toHaveBeenCalledWith('auth-1', {
      skipBrowserRedirect: true,
    });
    expect(browser.leavePage).toHaveBeenCalledWith(
      'https://claude.ai/api/mcp/auth_callback?code=c&state=s',
    );
  });

  it('denies and sends the browser back with the refusal', async () => {
    renderAt('/oauth/consent?authorization_id=auth-1');

    await userEvent.click(await screen.findByRole('button', { name: phrase('oauth.deny') }));

    expect(oauth.denyAuthorization).toHaveBeenCalledWith('auth-1', {
      skipBrowserRedirect: true,
    });
    expect(browser.leavePage).toHaveBeenCalledWith(
      'https://claude.ai/api/mcp/auth_callback?error=access_denied',
    );
    expect(oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it('goes straight back when consent was already given', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({
      data: { redirect_url: 'https://claude.ai/api/mcp/auth_callback?code=again' },
      error: null,
    });

    renderAt('/oauth/consent?authorization_id=auth-1');

    await vi.waitFor(() =>
      expect(browser.leavePage).toHaveBeenCalledWith(
        'https://claude.ai/api/mcp/auth_callback?code=again',
      ),
    );
    expect(
      screen.queryByRole('button', { name: phrase('oauth.approve') }),
    ).not.toBeInTheDocument();
  });

  it('shows the error state without an authorization id', async () => {
    renderAt('/oauth/consent');

    expect(await screen.findByText(phrase('oauth.invalid'))).toBeInTheDocument();
    expect(oauth.getAuthorizationDetails).not.toHaveBeenCalled();
  });

  it('shows the error state when Supabase does not know the request', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({
      data: null,
      error: new Error('authorization not found'),
    });

    renderAt('/oauth/consent?authorization_id=gone');

    expect(await screen.findByText(phrase('oauth.invalid'))).toBeInTheDocument();
  });

  it('says so when the decision cannot be sent', async () => {
    oauth.approveAuthorization.mockResolvedValue({ data: null, error: new Error('expired') });
    renderAt('/oauth/consent?authorization_id=auth-1');

    await userEvent.click(await screen.findByRole('button', { name: phrase('oauth.approve') }));

    expect(await screen.findByText(phrase('oauth.failed'))).toBeInTheDocument();
    expect(browser.leavePage).not.toHaveBeenCalled();
  });
});

describe('OAuthConsentPage against a look-alike client', () => {
  it('shows where the browser will return to', async () => {
    renderAt('/oauth/consent?authorization_id=auth-1');

    expect(
      await screen.findByText(phrase('oauth.returnsTo', { host: 'claude.ai' })),
    ).toBeInTheDocument();
  });

  it('will not approve a client that returns anywhere but Claude, whatever it calls itself', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({
      data: { ...DETAILS, redirect_uri: 'https://claude-ai.example.net/callback' },
      error: null,
    });

    renderAt('/oauth/consent?authorization_id=auth-1');

    expect(
      await screen.findByText(phrase('oauth.untrusted', { host: 'claude-ai.example.net' })),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: phrase('oauth.approve') }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: phrase('oauth.deny') })).toBeInTheDocument();
  });
});
