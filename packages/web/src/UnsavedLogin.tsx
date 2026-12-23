import { Button, Text } from '@eeennsu/web';
import { useState } from 'react';

import { copy } from './copy';
import { NameForm } from './NameForm';

type Props = { accountId: string; disabled: boolean; onSave: (name: string) => void };

export const UnsavedLogin = ({ accountId, disabled, onSave }: Props) => {
  const [name, setName] = useState('');
  const save = () => onSave(name);

  return (
    <div className='flex flex-col gap-3 rounded-lg border border-border p-4'>
      <div className='flex flex-col'>
        <Text className='font-semibold'>{copy.unsaved.title}</Text>
        <Text size='sm' tone='muted' className='wrap-anywhere'>
          {accountId}
        </Text>
      </div>
      <NameForm name={name} onNameChange={setName} onSubmit={save} disabled={disabled}>
        <Button label={copy.save} onClick={save} disabled={disabled} />
      </NameForm>
    </div>
  );
};
