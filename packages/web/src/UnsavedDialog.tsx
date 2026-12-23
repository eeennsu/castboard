import { Button, Dialog, Stack, Text } from '@eeennsu/web';
import { useRef, useState } from 'react';

import { copy } from './copy';
import { NameForm } from './NameForm';
import { useCommand, type Run } from './useCastboard';

type Props = {
  deviceKey: string;
  accountId: string;
  online: boolean;
  disabled: boolean;
  run: Run;
  onSwitch: (discardUnsaved: boolean) => void;
  onClose: () => void;
};

export const UnsavedDialog = ({
  deviceKey,
  accountId,
  online,
  disabled,
  run,
  onSwitch,
  onClose,
}: Props) => {
  const [name, setName] = useState('');
  const { reason, send } = useCommand(run, online);
  const hasLeft = useRef(false);

  const saveAndSwitch = async () => {
    const isSaved = await send({ type: 'save', deviceKey, name });
    // 저장된 state가 먼저 와서 대화상자가 닫혔어도 전환한다. 사용자가 취소하거나 버렸을 때만 멈춘다
    if (isSaved && !hasLeft.current) onSwitch(false);
  };
  const discardAndSwitch = () => {
    hasLeft.current = true;
    onSwitch(true);
  };
  const cancel = () => {
    hasLeft.current = true;
    onClose();
  };

  return (
    <Dialog open label={copy.unsaved.title} onOpenChange={cancel} className='w-11/12'>
      <div className='mt-3 flex flex-col gap-4'>
        <Text tone='muted' className='wrap-anywhere'>
          {accountId}
        </Text>
        <Text className='break-keep'>{copy.unsaved.warning}</Text>
        <NameForm
          name={name}
          onNameChange={setName}
          onSubmit={() => void saveAndSwitch()}
          reason={reason}
        >
          <Stack className='gap-2'>
            <Button
              label={copy.unsaved.saveAndSwitch}
              disabled={disabled}
              onClick={() => void saveAndSwitch()}
            />
            <Button
              variant='danger'
              label={copy.unsaved.discardAndSwitch}
              disabled={disabled}
              onClick={discardAndSwitch}
            />
            <Button variant='secondary' label={copy.cancel} onClick={cancel} />
          </Stack>
        </NameForm>
      </div>
    </Dialog>
  );
};
