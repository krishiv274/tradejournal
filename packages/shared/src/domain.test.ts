import { describe, expect, it } from 'vitest';
import {
  accountCreateSchema,
  accountUpdateSchema,
  decimalStringSchema,
  isValidTimezone,
  signUpInputSchema,
  userSettingsInputSchema,
} from './domain.js';

describe('isValidTimezone', () => {
  it.each(['UTC', 'Asia/Kolkata', 'America/New_York', 'Europe/London'])('accepts %s', (tz) => {
    expect(isValidTimezone(tz)).toBe(true);
  });

  it.each(['', 'Mars/Olympus', 'IST+5:30'])('rejects %j', (tz) => {
    expect(isValidTimezone(tz)).toBe(false);
  });
});

describe('decimalStringSchema', () => {
  it.each(['0', '25000', '25000.50', '-12.3456789012', '0.0000000001'])('accepts %s', (v) => {
    expect(decimalStringSchema.parse(v)).toBe(v);
  });

  it.each(['', '1e5', '12.', '.5', 'abc', '1.00000000001', '1234567890123456789'])(
    'rejects %j',
    (v) => {
      expect(decimalStringSchema.safeParse(v).success).toBe(false);
    },
  );
});

describe('accountCreateSchema', () => {
  it('applies defaults and leaves user-level defaults unresolved', () => {
    const parsed = accountCreateSchema.parse({ name: '  Zerodha Equity  ' });
    expect(parsed).toEqual({ name: 'Zerodha Equity', type: 'LIVE', initialBalance: '0' });
  });

  it('accepts a full Indian-market account', () => {
    const parsed = accountCreateSchema.parse({
      name: 'F&O',
      broker: 'Zerodha',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      type: 'LIVE',
      pnlMethod: 'FIFO',
      initialBalance: '500000.00',
      exchangeCalendar: 'XNSE',
    });
    expect(parsed.currency).toBe('INR');
  });

  it('rejects unknown currencies, zones and extra fields', () => {
    expect(accountCreateSchema.safeParse({ name: 'x', currency: 'BTC' }).success).toBe(false);
    expect(accountCreateSchema.safeParse({ name: 'x', timezone: 'Nowhere' }).success).toBe(false);
    expect(accountCreateSchema.safeParse({ name: 'x', userId: 'someone-else' }).success).toBe(
      false,
    );
  });

  it('rejects money sent as a JS number', () => {
    expect(accountCreateSchema.safeParse({ name: 'x', initialBalance: 1000.5 }).success).toBe(
      false,
    );
  });
});

describe('accountUpdateSchema', () => {
  it('accepts a partial update', () => {
    expect(accountUpdateSchema.parse({ status: 'CLOSED' })).toEqual({ status: 'CLOSED' });
  });

  it('rejects an empty update', () => {
    expect(accountUpdateSchema.safeParse({}).success).toBe(false);
  });
});

describe('userSettingsInputSchema', () => {
  it('accepts valid preferences', () => {
    const v = {
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      defaultPnlMethod: 'LIFO',
      theme: 'DARK',
    };
    expect(userSettingsInputSchema.parse(v)).toEqual(v);
  });

  it('rejects unknown keys such as email', () => {
    expect(userSettingsInputSchema.safeParse({ email: 'x@y.z' }).success).toBe(false);
  });

  it('rejects an empty patch', () => {
    expect(userSettingsInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('signUpInputSchema', () => {
  it('normalises the email', () => {
    const v = signUpInputSchema.parse({
      name: 'A',
      email: ' Ana@Example.COM ',
      password: 'x'.repeat(8),
    });
    expect(v.email).toBe('ana@example.com');
  });

  it('enforces password length', () => {
    expect(
      signUpInputSchema.safeParse({ name: 'A', email: 'a@b.co', password: 'short' }).success,
    ).toBe(false);
  });
});

describe('import schemas', () => {
  it('a partial execution edit does not re-apply defaults', async () => {
    const { executionUpdateSchema, executionInputSchema } = await import('./imports.js');
    expect(executionUpdateSchema.parse({ price: '430' })).toEqual({ price: '430' });
    expect(
      executionInputSchema.parse({
        symbol: 'msft',
        side: 'BUY',
        quantity: '1',
        price: '1',
        executedAt: '2026-11-20T10:00:00Z',
      }),
    ).toMatchObject({ symbol: 'MSFT', fees: '0', multiplier: '1', assetClass: 'EQUITY' });
  });

  it('rejects zero quantities, negative prices and an exit without its time', async () => {
    const { executionInputSchema, manualTradeSchema } = await import('./imports.js');
    const base = {
      symbol: 'X',
      side: 'BUY',
      quantity: '1',
      price: '1',
      executedAt: '2026-11-20T10:00:00Z',
    };
    expect(executionInputSchema.safeParse({ ...base, quantity: '0' }).success).toBe(false);
    expect(executionInputSchema.safeParse({ ...base, price: '-1' }).success).toBe(false);
    expect(
      manualTradeSchema.safeParse({
        symbol: 'X',
        side: 'LONG',
        quantity: '1',
        entryPrice: '1',
        entryAt: '2026-11-20T10:00:00Z',
        exitPrice: '2',
      }).success,
    ).toBe(false);
  });
});
