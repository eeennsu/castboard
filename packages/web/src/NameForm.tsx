import { Callout, Input, Label, Stack } from '@eeennsu/web';
import { useId, type ReactNode } from 'react';

import { copy } from './copy';

type Props = {
  name: string;
  onNameChange: (name: string) => void;
  onSubmit: () => void;
  reason?: string | null;
  disabled?: boolean;
  children: ReactNode;
};

export const NameForm = ({
  name,
  onNameChange,
  onSubmit,
  reason,
  disabled = false,
  children,
}: Props) => {
  const id = useId();

  return (
    <form
      className='flex flex-col gap-3'
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Stack className='gap-1'>
        <Label htmlFor={id}>{copy.cardName}</Label>
        <Input
          id={id}
          label={copy.cardName}
          value={name}
          onValueChange={onNameChange}
          disabled={disabled}
        />
      </Stack>
      {reason && (
        <div role='alert'>
          <Callout tone='danger'>{reason}</Callout>
        </div>
      )}
      {children}
    </form>
  );
};
