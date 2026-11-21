'use client';

import { passwordSchema } from '@tradejournal/shared';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/auth-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Card } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { authClient } from '@/lib/auth-client';

export default function SecurityPage() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const next = passwordSchema.safeParse(form.get('newPassword'));
    if (!next.success) {
      setError(next.error.issues[0]?.message ?? 'Invalid password');
      return;
    }
    if (form.get('confirm') !== next.data) {
      setError("New passwords don't match.");
      return;
    }
    setPending(true);
    setError(null);
    const { error: err } = await authClient.changePassword({
      currentPassword: String(form.get('currentPassword') ?? ''),
      newPassword: next.data,
      revokeOtherSessions: true,
    });
    setPending(false);
    if (err) {
      setError(
        err.code === 'INVALID_PASSWORD'
          ? 'Current password is incorrect.'
          : 'Could not change password.',
      );
      return;
    }
    formEl.reset();
    toast('Password changed. Other devices were signed out.');
  }

  return (
    <Card className="p-6">
      <h2 className="font-semibold">Change password</h2>
      <p className="mt-1 text-sm text-muted">
        Signed in with GitHub or Google only? Use &ldquo;Forgot password&rdquo; on the login page to
        set one.
      </p>
      <form onSubmit={onSubmit} className="mt-6 grid max-w-md gap-5" noValidate>
        <Field label="Current password">
          {(p) => (
            <Input {...p} name="currentPassword" type="password" autoComplete="current-password" />
          )}
        </Field>
        <Field label="New password" hint="At least 8 characters">
          {(p) => <Input {...p} name="newPassword" type="password" autoComplete="new-password" />}
        </Field>
        <Field label="Confirm new password">
          {(p) => <Input {...p} name="confirm" type="password" autoComplete="new-password" />}
        </Field>
        <FormError message={error} />
        <div>
          <Button type="submit" loading={pending}>
            Update password
          </Button>
        </div>
      </form>
    </Card>
  );
}
