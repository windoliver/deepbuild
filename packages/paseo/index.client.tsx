import { useState } from 'react';
import { useRpc, useSubscription } from '@getpaseo/plugin/client';
import { ScrollView, SettingsAction, SettingsRow, SettingsSection } from '@getpaseo/plugin/client/ui';
import { ANSWER, ITEMS, type Item, type Taken } from './shared/needs-you.ts';

interface SidebarView { id: string; title: string; description: string; Component: () => unknown }
interface Client { addSidebarView?(view: SidebarView): () => void }

function NeedsYou(): unknown {
  const [items, setItems] = useState<Item[]>([]);
  const [said, setSaid] = useState<Record<string, string>>({});
  useSubscription(ITEMS, {}, (event: { items: Item[] }) => setItems(event.items));
  const answer = useRpc(ANSWER) as (input: { thread_key: string; option: string; revision: number }) => Promise<Taken>;
  const tell = (item: Item, words: string): void => setSaid((before) => ({ ...before, [item.thread_key]: words }));
  const choose = (item: Item, option: string): void => {
    void answer({ thread_key: item.thread_key, option, revision: item.revision }).then(
      (taken) => tell(item, taken.taken ? 'Sent to DeepBuild' : taken.reason ?? 'Not taken'),
      (e: unknown) => tell(item, e instanceof Error ? e.message : String(e)),
    );
  };
  if (!items.length) return <ScrollView><SettingsRow label="Nothing needs you" /></ScrollView>;
  return (
    <ScrollView>
      {[...items].reverse().map((item) => (
        <SettingsSection key={item.thread_key} title={item.summary}>
          {item.refused ? <SettingsRow label="Refused" hint={item.refused} /> : null}
          {said[item.thread_key] ? <SettingsRow label={said[item.thread_key]!} /> : null}
          {item.answerable === 'answer'
            ? item.options.map((o) => <SettingsAction key={o.id} label={o.label} actionLabel="Choose" onPress={() => choose(item, o.id)} />)
            : <SettingsRow label={item.answerable === 'closed' ? 'Closed' : 'View only'} hint={item.link} />}
        </SettingsSection>
      ))}
    </ScrollView>
  );
}

export default function deepbuild(client: Client): () => void {
  if (typeof client.addSidebarView !== 'function') return () => undefined;
  return client.addSidebarView({ id: 'needs-you', title: 'Needs you', description: 'What DeepBuild waits on you for', Component: NeedsYou });
}
