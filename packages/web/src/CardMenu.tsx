import { Menu } from '@base-ui/react/menu';
import { Button, Callout, Dialog, Stack, Text } from '@eeennsu/web';
import type { CardView } from 'castboard/protocol';
import { useState } from 'react';

import { copy } from './copy';
import { NameForm } from './NameForm';
import { useCommand, type Run } from './useCastboard';

const ITEM_CLASS =
  'cursor-pointer rounded-sm px-3 py-2 outline-hidden data-disabled:cursor-default data-disabled:text-fg-muted data-highlighted:bg-surface-muted';

type DialogProps = { card: CardView; online: boolean; run: Run; onClose: () => void };

const RenameDialog = ({ card, online, run, onClose }: DialogProps) => {
  const [name, setName] = useState(card.name);
  const { reason, send } = useCommand(run, online);

  const rename = async () => {
    if (await send({ type: 'rename', cardId: card.id, name })) onClose();
  };

  return (
    <Dialog open label={copy.menu.rename} onOpenChange={onClose} className='w-11/12'>
      <div className='mt-3'>
        <NameForm name={name} onNameChange={setName} onSubmit={() => void rename()} reason={reason}>
          <Stack direction='row' justify='end' className='gap-2'>
            <Button variant='secondary' label={copy.cancel} onClick={onClose} />
            <Button label={copy.menu.rename} disabled={!online} onClick={() => void rename()} />
          </Stack>
        </NameForm>
      </div>
    </Dialog>
  );
};

const RemoveDialog = ({ card, online, run, onClose }: DialogProps) => {
  const { reason, send } = useCommand(run, online);

  const remove = async () => {
    if (await send({ type: 'remove', cardId: card.id })) onClose();
  };

  return (
    <Dialog open label={copy.remove.title} onOpenChange={onClose} className='w-11/12'>
      <div className='mt-3 flex flex-col gap-4'>
        <Text className='wrap-anywhere break-keep'>{copy.remove.warning(card.name)}</Text>
        {reason && (
          <div role='alert'>
            <Callout tone='danger'>{reason}</Callout>
          </div>
        )}
        <Stack direction='row' justify='end' className='gap-2'>
          <Button variant='secondary' label={copy.cancel} onClick={onClose} />
          <Button
            variant='danger'
            label={copy.menu.remove}
            disabled={!online}
            onClick={() => void remove()}
          />
        </Stack>
      </div>
    </Dialog>
  );
};

type Props = {
  card: CardView;
  online: boolean;
  run: Run;
  disabled: boolean;
  canOverwrite: boolean;
  onOverwrite: () => void;
};

export const CardMenu = ({ card, online, run, disabled, canOverwrite, onOverwrite }: Props) => {
  const [dialog, setDialog] = useState<'rename' | 'remove' | null>(null);
  const close = () => setDialog(null);

  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          disabled={disabled}
          aria-label={copy.menu.label(card.name)}
          className='rounded-md p-3 text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus enabled:cursor-pointer enabled:hover:bg-surface-muted disabled:text-fg-muted'
        >
          ⋯
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align='end' sideOffset={4}>
            <Menu.Popup className='rounded-md border border-border bg-surface p-1 text-fg shadow-md outline-hidden'>
              <Menu.Item className={ITEM_CLASS} onClick={() => setDialog('rename')}>
                {copy.menu.rename}
              </Menu.Item>
              <Menu.Item className={ITEM_CLASS} disabled={!canOverwrite} onClick={onOverwrite}>
                {copy.menu.overwrite}
              </Menu.Item>
              <Menu.Item className={ITEM_CLASS} onClick={() => setDialog('remove')}>
                {copy.menu.remove}
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      {dialog === 'rename' && (
        <RenameDialog card={card} online={online} run={run} onClose={close} />
      )}
      {dialog === 'remove' && (
        <RemoveDialog card={card} online={online} run={run} onClose={close} />
      )}
    </>
  );
};
