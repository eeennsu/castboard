import { cn } from '@eeennsu/web';
import type { ReactNode } from 'react';

type Props = {
  name: string;
  expiry?: string;
  notes?: string[];
  isCurrent: boolean;
  disabled: boolean;
  onSelect: () => void;
  children?: ReactNode;
};

export const CardRow = ({
  name,
  expiry,
  notes = [],
  isCurrent,
  disabled,
  onSelect,
  children,
}: Props) => (
  <li className='flex items-start gap-1'>
    <button
      type='button'
      // disabled로 잠그면 방금 누른 줄이 초점을 잃는다
      aria-disabled={disabled || undefined}
      aria-current={isCurrent || undefined}
      onClick={disabled ? undefined : onSelect}
      className={cn(
        'flex min-w-0 flex-1 items-start gap-3 rounded-md p-3 text-start text-fg',
        'not-aria-disabled:cursor-pointer not-aria-disabled:active:opacity-80 aria-disabled:text-fg-muted',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus',
        isCurrent ? 'bg-brand-subtle' : 'not-aria-disabled:hover:bg-surface-muted',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'mt-1 size-4 shrink-0 rounded-full border-2',
          isCurrent ? 'border-brand bg-brand' : 'border-fg-muted',
        )}
      />
      <span className='flex min-w-0 flex-1 flex-col gap-1'>
        <span className='flex items-start justify-between gap-2'>
          <span className={cn('min-w-0 wrap-anywhere', isCurrent && 'font-semibold')}>{name}</span>
          {expiry && <span className='shrink-0 text-sm leading-6 text-fg-muted'>{expiry}</span>}
        </span>
        {notes.map((note) => (
          <span key={note} className='text-sm break-keep text-fg-muted'>
            {note}
          </span>
        ))}
      </span>
    </button>
    {children}
  </li>
);
