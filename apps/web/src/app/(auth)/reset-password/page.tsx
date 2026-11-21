'use client';

import { passwordSchema } from '@tradejournal/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AuthHeading, FormError } from '@/components/auth-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { authClient } from '@/lib/auth-client';

function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token');
  const linkError = params.get('error');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!token || linkError) {
    return (
      <>
        <AuthHeading
          title="Link expired"
          subtitle="This reset link is invalid or has expired. Request a new one."
        />
        <Link href="/forgot-password" className="text-sm font-medium text-accent hover:underline">
          Send a new link
        </Link>
      </>
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = passwordSchema.safeParse(form.get('password'));
    if (!password.success) {
      setError(password.error.issues[0]?.message ?? 'Invalid password');
      return;
    }
    if (form.get('confirm') !== password.data) {
      setError("Passwords don't match.");
      return;
    }
    setPending(true);
    setError(null);
    const { error: err } = await authClient.resetPassword({
      newPassword: password.data,
      token: token!,
    });
    if (err) {
      setPending(false);
      setError('This reset link is invalid or has expired. Request a new one.');
      return;
    }
    toast('Password updated — log in with your new password');
    router.replace('/login');
  }

  return (
    <>
      <AuthHeading title="Choose a new password" subtitle="You'll be signed out everywhere else." />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="New password" hint="At least 8 characters">
          {(p) => (
            <Input {...p} name="password" type="password" autoComplete="new-password" required />
          )}
        </Field>
        <Field label="Confirm password">
          {(p) => (
            <Input {...p} name="confirm" type="password" autoComplete="new-password" required />
          )}
        </Field>
        <FormError message={error} />
        <Button type="submit" size="lg" loading={pending} className="mt-2">
          Update password
        </Button>
      </form>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
