'use client';

import { emailSchema } from '@tradejournal/shared';
import { MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthHeading, FormError } from '@/components/auth-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { authClient, authErrorMessage } from '@/lib/auth-client';

export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = emailSchema.safeParse(new FormData(e.currentTarget).get('email'));
    if (!email.success) {
      setError('Enter a valid email.');
      return;
    }
    setPending(true);
    setError(null);
    const { error: err } = await authClient.requestPasswordReset({
      email: email.data,
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setPending(false);
    if (err) setError(authErrorMessage(err));
    else setSentTo(email.data);
  }

  if (sentTo) {
    return (
      <div className="animate-pop text-center" data-testid="reset-sent">
        <span className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent shadow-[0_0_30px_var(--glow)]">
          <MailCheck className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
        <p className="mt-2 text-sm text-muted">
          If an account exists for <span className="text-foreground">{sentTo}</span>, a reset link
          is on its way. It expires in one hour.
        </p>
        <Link href="/login" className="mt-8 inline-block text-sm text-accent hover:underline">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <>
      <AuthHeading
        title="Reset your password"
        subtitle="Enter your email and we'll send you a link to choose a new one."
      />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Email">
          {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
        </Field>
        <FormError message={error} />
        <Button type="submit" size="lg" loading={pending} className="mt-2">
          Send reset link
        </Button>
        <Link href="/login" className="text-center text-sm text-muted hover:text-foreground">
          Back to log in
        </Link>
      </form>
    </>
  );
}
