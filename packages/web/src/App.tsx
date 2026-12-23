import { Callout, Card, CodeBlock, Stack, Text } from '@eeennsu/web';
import { useEffect, useState } from 'react';

import { copy } from './copy';
import { DeviceColumn } from './DeviceColumn';
import { useCastboard, type Run, type StateMessage } from './useCastboard';
import { columnsOf } from './view';

const CLOCK_MS = 60_000;
const SKELETON_ROWS = ['w-1/2', 'w-full', 'w-full', 'w-full'];

const useNow = () => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
};

const Skeleton = () => (
  <div role='img' aria-label={copy.loading} className='w-full sm:w-96'>
    <Card className='flex flex-col gap-4 p-4'>
      {SKELETON_ROWS.map((width, index) => (
        <div
          key={index}
          className={`h-8 rounded-md bg-surface-muted motion-safe:animate-pulse ${width}`}
        />
      ))}
    </Card>
  </div>
);

const NoDevice = () => (
  <Card className='flex w-full max-w-2xl flex-col gap-4 p-4 sm:p-6'>
    <Text heading='2' size='lg'>
      {copy.empty.title}
    </Text>
    <Text className='break-keep'>{copy.empty.guide}</Text>
    <CodeBlock>{copy.empty.example}</CodeBlock>
    <Text size='sm' tone='muted' className='break-keep'>
      {copy.empty.condition}
    </Text>
  </Card>
);

type ColumnsProps = { state: StateMessage; online: boolean; run: Run };

const Columns = ({ state, online, run }: ColumnsProps) => {
  const now = useNow();
  if (state.devices.length === 0) return <NoDevice />;
  return columnsOf(state).map((column) => (
    <DeviceColumn key={column.device.key} column={column} now={now} online={online} run={run} />
  ));
};

export const App = () => {
  const { state, online, run } = useCastboard();
  const isLost = state !== null && !online;

  return (
    <main className='min-h-dvh p-4 sm:p-6'>
      <div role='status'>
        {isLost && (
          <Callout tone='warning' className='mb-4'>
            {copy.offline}
          </Callout>
        )}
      </div>
      <Stack direction='row' align='center' justify='between' className='mb-4 gap-2'>
        <Text heading='1' size='xl'>
          {copy.title}
        </Text>
        {!isLost && (
          <Text size='sm' tone={online ? 'success' : 'muted'}>
            {online ? copy.online : copy.connecting}
          </Text>
        )}
      </Stack>
      <div className='flex flex-wrap items-start gap-4'>
        {state ? <Columns state={state} online={online} run={run} /> : <Skeleton />}
      </div>
    </main>
  );
};
