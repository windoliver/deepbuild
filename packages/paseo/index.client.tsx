import { useState } from 'react';
import { useRpc, useSubscription } from '@getpaseo/plugin/client';
import { ScrollView, SettingsAction, SettingsCard, SettingsRow } from '@getpaseo/plugin/client/ui';
import { ANSWER, ITEMS, type Item, type Taken } from './shared/needs-you.ts';

interface SidebarView { id: string; title: string; description: string; Component: () => unknown }
interface Client { addSidebarView?(view: SidebarView): () => void }

function NeedsYou(): unknown {
  const [items, setItems] = useState<Item[] | undefined>(undefined);
  const [said, setSaid] = useState<Record<string, string>>({});
  useSubscription(ITEMS, {}, (event: { items: Item[] }) => setItems(event.items));
  const answer = useRpc(ANSWER) as (input: { thread_key: string; option: string; revision: number }) => Promise<Taken>;
  const keyOf = (item: Item): string => `${item.thread_key}#${item.revision}`;
  const tell = (item: Item, words: string): void => setSaid((before) => ({ ...before, [keyOf(item)]: words }));
  const choose = (item: Item, option: string): void => {
    void answer({ thread_key: item.thread_key, option, revision: item.revision }).then(
      (taken) => tell(item, taken.taken ? 'Sent to DeepBuild' : taken.reason ?? 'Not taken'),
      (e: unknown) => tell(item, e instanceof Error ? e.message : String(e)),
    );
  };
  if (!items) return <ScrollView><SettingsRow label="Loading" /></ScrollView>;
  if (!items.length) return <ScrollView><SettingsRow label="Nothing needs you" /></ScrollView>;
  return (
    <ScrollView contentContainerStyle={{ gap: 16, paddingHorizontal: 12 }}>
      {[...items].reverse().map((item) => (
        <SettingsCard key={item.thread_key}>
          <SettingsRow label={item.summary} />
          {item.refused ? <SettingsRow label="Refused" hint={item.refused} /> : null}
          {said[keyOf(item)] ? <SettingsRow label={said[keyOf(item)]!} /> : null}
          {item.answerable === 'answer'
            ? item.options.map((o) => <SettingsAction key={o.id} label={o.label} actionLabel="Choose" onPress={() => choose(item, o.id)} />)
            : <SettingsRow label={item.answerable === 'closed' ? 'Closed' : 'View only'} hint={item.link} />}
        </SettingsCard>
      ))}
    </ScrollView>
  );
}

export default function deepbuild(client: Client): () => void {
  if (typeof client.addSidebarView !== 'function') return () => undefined;
  return client.addSidebarView({ id: 'needs-you', title: 'Needs you', description: 'What DeepBuild waits on you for', Component: NeedsYou });
}
