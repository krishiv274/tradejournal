'use client';

import {
  CURRENCIES,
  CURRENCY_CODES,
  type ThemePreference,
  type UserSettingsInput,
} from '@tradejournal/shared';
import { useTheme } from 'next-themes';
import { ChoiceCards, type Choice } from '@/components/choice-cards';
import { TimezoneOptions } from '@/components/timezone-options';
import { Field, Select } from '@/components/ui/field';
import { Card } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { PNL_CHOICES } from '@/lib/labels';
import { useMe, useUpdateMe } from '@/lib/queries';

function ThemeSwatch({ bg, surface, accent }: { bg: string; surface: string; accent: string }) {
  return (
    <span
      className="mb-2 flex h-16 items-end gap-1.5 overflow-hidden rounded-lg border border-border p-2"
      style={{ background: bg }}
      aria-hidden="true"
    >
      <span className="h-6 w-8 rounded" style={{ background: surface }} />
      <span className="h-10 w-8 rounded" style={{ background: surface }} />
      <span className="h-8 w-8 rounded" style={{ background: accent }} />
    </span>
  );
}

const THEME_CHOICES: Choice<ThemePreference>[] = [
  {
    value: 'DARK',
    label: 'OLED dark',
    description: 'True black with violet accents.',
    preview: <ThemeSwatch bg="#000" surface="#15101c" accent="#b77cff" />,
  },
  {
    value: 'LIGHT',
    label: 'Light',
    description: 'Lavender-white, for bright rooms.',
    preview: <ThemeSwatch bg="#fbf9ff" surface="#efe9f8" accent="#7c3aed" />,
  },
  {
    value: 'SYSTEM',
    label: 'System',
    description: 'Follow your device setting.',
    preview: (
      <span className="mb-2 grid h-16 grid-cols-2 overflow-hidden rounded-lg border border-border">
        <span className="bg-black" />
        <span className="bg-[#fbf9ff]" />
      </span>
    ),
  },
];

export default function PreferencesPage() {
  const { data: me } = useMe();
  const update = useUpdateMe();
  const { setTheme } = useTheme();
  if (!me) return null;

  // Every change saves immediately (optimistic), with a toast as confirmation.
  function save(input: UserSettingsInput, label: string) {
    update.mutate(input, {
      onSuccess: () => toast(`${label} saved`),
      onError: () => toast(`Could not save ${label.toLowerCase()}`, 'error'),
    });
  }

  return (
    <div className="stagger flex flex-col gap-6">
      <Card className="p-6">
        <h2 className="font-semibold">Region</h2>
        <p className="mt-1 text-sm text-muted">
          Defaults for reports and for new accounts. Each account can override them.
        </p>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <Field label="Time zone" hint="Trading days and journal dates use this zone.">
            {(p) => (
              <Select
                {...p}
                name="timezone"
                value={me.timezone}
                onChange={(e) => save({ timezone: e.target.value }, 'Time zone')}
              >
                <TimezoneOptions current={me.timezone} />
              </Select>
            )}
          </Field>
          <Field label="Reporting currency">
            {(p) => (
              <Select
                {...p}
                name="currency"
                value={me.currency}
                onChange={(e) =>
                  save({ currency: e.target.value as UserSettingsInput['currency'] }, 'Currency')
                }
              >
                {CURRENCY_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c} — {CURRENCIES[c].name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="font-semibold">P&amp;L calculation</h2>
        <p className="mt-1 mb-5 text-sm text-muted">
          How partial exits are matched to entries. Used as the default for new accounts.
        </p>
        <ChoiceCards
          name="pnl"
          legend="Default P&L method"
          value={me.defaultPnlMethod}
          options={PNL_CHOICES}
          onChange={(v) => save({ defaultPnlMethod: v }, 'P&L method')}
        />
      </Card>

      <Card className="p-6">
        <h2 className="mb-5 font-semibold">Appearance</h2>
        <ChoiceCards
          name="theme"
          legend="Theme"
          value={me.theme}
          options={THEME_CHOICES}
          onChange={(v) => {
            setTheme(v.toLowerCase());
            save({ theme: v }, 'Theme');
          }}
        />
      </Card>
    </div>
  );
}
