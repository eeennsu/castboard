import { Button, Dialog, Stack, Text } from '@eeennsu/web';
import { useState } from 'react';

import { copy } from './copy';
import { NameForm } from './NameForm';
import { useCommand, type Run } from './useCastboard';

type Props = {
  deviceKey: string;
  run: Run;
  onSwitch: (discardUnsaved: boolean) => void;
  onClose: () => void;
};

export const UnsavedDialog = ({ deviceKey, run, onSwitch, onClose }: Props) => {
  const [name, setName] = useState('');
  const { reason, send } = useCommand(run);

  const saveAndSwitch = async () => {
    if (await send({ type: 'save', deviceKey, name })) onSwitch(false);
  };

  return (
    <Dialog open label={copy.unsaved.title} onOpenChange={onClose} className='w-11/12'>
      <div className='mt-3 flex flex-col gap-4'>
        <Text className='break-keep'>{copy.unsaved.warning}</Text>
        <NameForm
          name={name}
          onNameChange={setName}
          onSubmit={() => void saveAndSwitch()}
          reason={reason}
        >
          <Stack className='gap-2'>
            <Button label={copy.unsaved.saveAndSwitch} onClick={() => void saveAndSwitch()} />
            <Button
              variant='danger'
              label={copy.unsaved.discardAndSwitch}
              onClick={() => onSwitch(true)}
            />
            <Button variant='secondary' label={copy.cancel} onClick={onClose} />
          </Stack>
        </NameForm>
      </div>
    </Dialog>
  );
};
