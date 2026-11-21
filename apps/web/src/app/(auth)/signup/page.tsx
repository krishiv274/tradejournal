'use client';

import { signUpInputSchema } from '@tradejournal/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AuthHeading, FormError, OAuthButtons } from '@/components/auth-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { authClient, authErrorMessage } from '@/lib/auth-client';

type Errors = Partial<Record<'name' | 'email' | 'password', string>>;

export default function SignupPage() {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = signUpInputSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Errors;
        next[key] ??= key === 'email' ? 'Enter a valid email' : issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setFormError(null);
    setPending(true);
    const { error } = await authClient.signUp.email(parsed.data);
    if (error) {
      setPending(false);
      setFormError(
        error.code === 'USER_ALREADY_EXISTS' ||
          error.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL'
          ? 'An account with this email already exists.'
          : authErrorMessage(error),
      );
      return;
    }
    // New users land in account setup: nothing to journal until an account exists.
    router.replace('/settings/accounts?new=1');
    router.refresh();
  }

  return (
    <>
      <AuthHeading
        title="Create your journal"
        subtitle={
          <>
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-accent hover:underline">
              Log in
            </Link>
          </>
        }
      />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Name" error={errors.name}>
          {(p) => <Input {...p} name="name" autoComplete="name" required />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => <Input {...p} name="email" type="email" autoComplete="email" required />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters">
          {(p) => (
            <Input {...p} name="password" type="password" autoComplete="new-password" required />
          )}
        </Field>
        <FormError message={formError} />
        <Button type="submit" size="lg" loading={pending} className="mt-2">
          Create account
        </Button>
      </form>
      <OAuthButtons callbackURL="/settings/accounts?new=1" />
    </>
  );
}
