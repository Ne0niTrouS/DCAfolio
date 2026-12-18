import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { Alert } from '@/components/Alert';
import { AuthBackdrop, AuthCard } from '@/components/AuthBackdrop';
import { BrandMark, BrandWordmark } from '@/components/Brand';
import { Button } from '@/components/Button';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useLanguage } from '@/i18n/use-language';
import { leavePage } from '@/lib/browser';
import { supabase } from '@/lib/supabase';

type Request = { id: string; client: string; email: string; returnsTo: string };

/**
 * Where an approval may send the browser. With automatic client registration
 * anyone can register a client and call it "Claude"; the name is the
 * registrant's choice, the redirect is not something they can fake. Only
 * Claude's own callback hosts get an Allow button.
 */
const TRUSTED_REDIRECT_HOSTS = ['claude.ai', 'claude.com'];

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function trusted(host: string): boolean {
  return TRUSTED_REDIRECT_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

type State =
  | { kind: 'loading' }
  | { kind: 'invalid' }
  | { kind: 'ask'; request: Request; pending: boolean; failed: boolean };

/**
 * Where Supabase Auth's OAuth server sends the owner when Claude asks to
 * connect. The owner is already signed in (the route is protected), sees who
 * is asking and that the access is read-only, and decides. Either answer hands
 * the browser back to the asking app.
 */
export function OAuthConsentPage() {
  const { t } = useLanguage();
  const [params] = useSearchParams();
  const authorizationId = params.get('authorization_id');
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    if (!authorizationId) return;
    let live = true;
    void supabase.auth.oauth
      .getAuthorizationDetails(authorizationId)
      .then(({ data, error }) => {
        if (!live) return;
        if (error || !data) {
          setState({ kind: 'invalid' });
        } else if ('redirect_url' in data) {
          // Consent was given before: nothing to ask.
          leavePage(data.redirect_url);
        } else {
          setState({
            kind: 'ask',
            request: {
              id: data.authorization_id,
              client: data.client.name,
              email: data.user.email,
              returnsTo: hostOf(data.redirect_uri),
            },
            pending: false,
            failed: false,
          });
        }
      });
    return () => {
      live = false;
    };
  }, [authorizationId]);

  // Without an id there is nothing to ask Supabase about.
  const shown: State = authorizationId ? state : { kind: 'invalid' };

  async function decide(request: Request, approve: boolean) {
    setState({ kind: 'ask', request, pending: true, failed: false });
    const options = { skipBrowserRedirect: true };
    const { data, error } = approve
      ? await supabase.auth.oauth.approveAuthorization(request.id, options)
      : await supabase.auth.oauth.denyAuthorization(request.id, options);
    if (error || !data) {
      setState({ kind: 'ask', request, pending: false, failed: true });
      return;
    }
    leavePage(data.redirect_url);
  }

  return (
    <AuthBackdrop>
      <div className="mb-4 flex justify-end">
        <LanguageSelector />
      </div>

      <AuthCard>
        <header className="flex flex-col items-center text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-accent/10 text-accent-bright ring-1 ring-accent/30">
            <BrandMark className="size-8" />
          </span>
          <h1 className="mt-4 text-3xl text-white">
            <BrandWordmark />
          </h1>
          <p className="mt-1 text-sm text-nav-ink-muted">{t('oauth.title')}</p>
        </header>

        <div className="mt-7 flex flex-col gap-4">
          {shown.kind === 'loading' ? (
            <p role="status" className="text-center text-sm text-nav-ink-muted">
              {t('oauth.loading')}
            </p>
          ) : null}

          {shown.kind === 'invalid' ? <Alert surface="dark">{t('oauth.invalid')}</Alert> : null}

          {state.kind === 'ask' ? (
            <>
              {state.failed ? <Alert surface="dark">{t('oauth.failed')}</Alert> : null}
              <p className="text-center text-base text-white">
                {t('oauth.request', { client: state.request.client })}
              </p>
              <p className="text-center text-sm text-nav-ink-muted">{t('oauth.readOnly')}</p>
              {trusted(state.request.returnsTo) ? (
                <p className="text-center text-xs text-nav-ink-muted">
                  {t('oauth.returnsTo', { host: state.request.returnsTo })}
                </p>
              ) : (
                <Alert surface="dark">
                  {t('oauth.untrusted', { host: state.request.returnsTo })}
                </Alert>
              )}
              <p className="text-center text-xs text-nav-ink-muted">
                {t('oauth.signedInAs', { email: state.request.email })}
              </p>
              <div className="mt-2 flex gap-3 *:flex-1">
                <Button
                  variant="secondary"
                  disabled={state.pending}
                  onClick={() => void decide(state.request, false)}
                >
                  {t('oauth.deny')}
                </Button>
                {trusted(state.request.returnsTo) ? (
                  <Button
                    disabled={state.pending}
                    onClick={() => void decide(state.request, true)}
                  >
                    {t('oauth.approve')}
                  </Button>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </AuthCard>
    </AuthBackdrop>
  );
}
