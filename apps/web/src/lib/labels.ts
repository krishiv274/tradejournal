import type { AccountType, PnlMethod } from '@tradejournal/shared';
import type { Choice } from '@/components/choice-cards';

export const PNL_CHOICES: Choice<PnlMethod>[] = [
  { value: 'FIFO', label: 'FIFO', description: 'First in, first out. The usual broker default.' },
  { value: 'LIFO', label: 'LIFO', description: 'Last in, first out. Newest lots close first.' },
  {
    value: 'WAVG',
    label: 'Weighted average',
    description: 'Exits are matched at the average entry price.',
  },
];

export const ACCOUNT_TYPE_CHOICES: Choice<AccountType>[] = [
  { value: 'LIVE', label: 'Live', description: 'Real money at a broker.' },
  { value: 'DEMO', label: 'Demo', description: 'Paper or simulated trading.' },
  { value: 'PROP', label: 'Prop firm', description: 'Evaluation or funded account.' },
];

export const PNL_LABEL: Record<PnlMethod, string> = {
  FIFO: 'FIFO',
  LIFO: 'LIFO',
  WAVG: 'Avg cost',
};
