import { Badge, Button, Callout, Card, cn, Stack, Text } from '@eeennsu/web';
import type { CardView } from 'castboard/protocol';
import { useState } from 'react';

import { CardMenu } from './CardMenu';
import { CardRow } from './CardRow';
import { copy } from './copy';
import { UnsavedDialog } from './UnsavedDialog';
import { UnsavedLogin } from './UnsavedLogin';
import { useCommand, type Run } from './useCastboard';
import { useKeepFocus } from './useKeepFocus';
import { expiryLabel, isExpired, type Column } from './view';

type Props = { column: Column; now: number; online: boolean; run: Run };

export const DeviceColumn = ({ column, now, online, run }: Props) => {
  const { device, cards, currentCardId, unsaved, usedElsewhere } = column;
  const { key: deviceKey, login, status } = device;
  const situation = JSON.stringify([status, login?.accountId]);
  const { reason, send, clear } = useCommand(run, online, situation);
  const { container, onFocus, onBlur } = useKeepFocus();
  const [asking, setAsking] = useState<{ target: string | null; accountId: string } | null>(null);
  // 물어본 계정이 아니면 다른 계정이 그 이름으로 저장되거나 버려진다
  if (asking && !(unsaved && login?.accountId === asking.accountId)) setAsking(null);

  const isReachable = online && device.connected;
  const isLocked = !isReachable || status.kind === 'switching';
  const canRetry =
    isReachable &&
    status.kind === 'failed' &&
    !cards.some(({ id, expiresAt }) => id === status.target && isExpired(expiresAt, now));

  const switchTo = (target: string | null, discardUnsaved: boolean) => {
    setAsking(null);
    void send({ type: 'switch', deviceKey, target, discardUnsaved });
  };
  const choose = (target: string | null) =>
    unsaved && login ? setAsking({ target, accountId: login.accountId }) : switchTo(target, false);

  const notesOf = (card: CardView) => [
    ...(usedElsewhere.has(card.id) ? [copy.usedElsewhere] : []),
    ...(isExpired(card.expiresAt, now) ? [copy.revive] : []),
  ];

  return (
    <section
      ref={container}
      tabIndex={-1}
      aria-label={device.name}
      onFocus={onFocus}
      onBlur={onBlur}
      className='w-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus sm:w-96'
    >
      <Card className='flex flex-col gap-4 p-4'>
        <div className='flex flex-col gap-1'>
          <Stack direction='row' align='start' justify='between' className='gap-2'>
            <Text heading='2' size='lg' className='min-w-0 wrap-anywhere'>
              {device.name}
            </Text>
            <Badge className='shrink-0'>{copy.platform[device.platform]}</Badge>
          </Stack>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <Text size='sm' tone='muted' className='min-w-0 wrap-anywhere'>
              {`${device.app} · ${device.env}`}
            </Text>
            <div role='status' className={cn(status.kind === 'failed' && 'basis-full')}>
              {status.kind === 'switching' && (
                <Text size='sm' tone='info' className='font-semibold'>
                  {copy.status.switching}
                </Text>
              )}
              {status.kind === 'switched' && (
                <Text size='sm' tone='success' className='font-semibold'>
                  {copy.status.switched}
                </Text>
              )}
              {status.kind === 'failed' && (
                <Callout tone='danger' title={copy.status.failed}>
                  <p className='wrap-anywhere'>{status.reason}</p>
                </Callout>
              )}
            </div>
          </div>
          {status.kind === 'failed' && (
            <Stack direction='row' className='mt-2 gap-2'>
              <Button
                size='sm'
                label={copy.retry}
                disabled={!canRetry}
                onClick={() => choose(status.target)}
              />
              <Button
                size='sm'
                variant='secondary'
                label={copy.dismiss}
                disabled={!online}
                onClick={() => void send({ type: 'dismiss', deviceKey })}
              />
            </Stack>
          )}
          {reason && (
            <div className='mt-2 flex flex-col items-start gap-2'>
              <div role='alert' className='w-full'>
                <Callout tone='danger'>{reason}</Callout>
              </div>
              <Button size='sm' variant='secondary' label={copy.dismiss} onClick={clear} />
            </div>
          )}
        </div>

        {unsaved && login && (
          <UnsavedLogin
            key={login.accountId}
            accountId={login.accountId}
            disabled={isLocked}
            onSave={(name) => void send({ type: 'save', deviceKey, name })}
          />
        )}

        <ul aria-label={copy.accounts} className='flex flex-col gap-1'>
          {cards.map((card) => (
            <CardRow
              key={card.id}
              name={card.name}
              expiry={expiryLabel(card.expiresAt, now)}
              notes={notesOf(card)}
              isCurrent={card.id === currentCardId}
              disabled={isLocked || isExpired(card.expiresAt, now)}
              onSelect={() => choose(card.id)}
            >
              <CardMenu
                card={card}
                online={online}
                run={run}
                disabled={isLocked}
                canOverwrite={login !== null}
                onOverwrite={() => void send({ type: 'overwrite', deviceKey, cardId: card.id })}
              />
            </CardRow>
          ))}
          <CardRow
            name={copy.loggedOut}
            isCurrent={login === null}
            disabled={isLocked}
            onSelect={() => choose(null)}
          />
        </ul>
      </Card>

      {asking && (
        <UnsavedDialog
          deviceKey={deviceKey}
          accountId={asking.accountId}
          online={online}
          disabled={isLocked}
          run={run}
          onSwitch={(discardUnsaved) => switchTo(asking.target, discardUnsaved)}
          onClose={() => setAsking(null)}
        />
      )}
    </section>
  );
};
