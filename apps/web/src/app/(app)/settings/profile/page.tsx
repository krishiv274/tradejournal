'use client';

import { displayNameSchema } from '@tradejournal/shared';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Card } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { initials } from '@/lib/format';
import { useMe, useUpdateMe } from '@/lib/queries';

export default function ProfilePage() {
  const { data: me } = useMe();
  const update = useUpdateMe();
  const [error, setError] = useState<string>();
  if (!me) return null;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = displayNameSchema.safeParse(new FormData(e.currentTarget).get('name'));
    if (!name.success) {
      setError(name.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    update.mutate(
      { name: name.data },
      {
        onSuccess: () => toast('Profile saved'),
        onError: () => toast('Could not save profile', 'error'),
      },
    );
  }

  return (
    <Card className="p-6">
      <div className="flex items-center gap-4">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-lg font-semibold text-accent-strong ring-1 ring-accent/40 shadow-[0_0_30px_-6px_var(--glow)]">
          {initials(me.name)}
        </span>
        <div>
          <p className="font-semibold">{me.name}</p>
          <p className="text-sm text-muted">
            Member since{' '}
            {new Date(me.createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </p>
        </div>
      </div>
      <form onSubmit={onSubmit} className="mt-8 grid max-w-xl gap-5" noValidate>
        <Field label="Display name" error={error}>
          {(p) => <Input {...p} name="name" defaultValue={me.name} autoComplete="name" />}
        </Field>
        <Field label="Email" hint="Email changes are not supported yet.">
          {(p) => <Input {...p} value={me.email} disabled readOnly />}
        </Field>
        <div>
          <Button type="submit" loading={update.isPending}>
            Save profile
          </Button>
        </div>
      </form>
    </Card>
  );
}
