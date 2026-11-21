'use client';

import { signInInputSchema } from '@tradejournal/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthHeading, FormError, OAuthButtons } from '@/components/auth-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { authClient, authErrorMessage } from '@/lib/auth-client';

/** Only same-site relative paths are honoured as post-login destinations. */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = signInInputSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) {
      setError('Enter your email and password.');
      return;
    }
    setPending(true);
    setError(null);
    const { error: err } = await authClient.signIn.email(parsed.data);
    if (err) {
      setPending(false);
      setError(err.status === 401 ? 'Incorrect email or password.' : authErrorMessage(err));
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <>
      <AuthHeading
        title="Welcome back"
        subtitle={
          <>
            New here?{' '}
            <Link href="/signup" className="font-medium text-accent hover:underline">
              Create an account
            </Link>
          </>
        }
      />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Email">
          {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
        </Field>
        <Field
          label="Password"
          hint={
            <Link href="/forgot-password" className="text-accent hover:underline">
              Forgot your password?
            </Link>
          }
        >
          {(p) => (
            <Input
              {...p}
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          )}
        </Field>
        <FormError message={error} />
        <Button type="submit" size="lg" loading={pending} className="mt-2">
          Log in
        </Button>
      </form>
      <OAuthButtons callbackURL={next} />
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
