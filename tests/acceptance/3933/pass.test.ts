import { expect, it } from 'vitest';
import { HEAD_MB, LATER_MB, openWorld, show, type Reply } from './world.ts';

const AC = '#3933.1ef3e2a3';
const STREAM = 200;
const STEP_MS = 15_000;

it(`${AC} a later waiter that fits starts while the head waiter can't be admitted for its memory, and the head waiter starts once memory frees`, async () => {
  const w = await openWorld();
  try {
    let availableMb = 300;
    w.available = () => availableMb;
    const head = await w.join('HEAD', 'head build');
    expect(head.status, `the head waiter, admitted on ${HEAD_MB} MB with ${availableMb} MB available, waits: ${show(head)}`).toBe('waiting');
    const later = await w.join('LATER', 'later build');
    expect(later.status, `a later waiter admitted on ${LATER_MB} MB, with ${availableMb} MB available and every slot free, starts while the head waiter can't be admitted on its ${HEAD_MB} MB: ${show(later)}`).toBe('granted');
    expect(await w.holds('LATER'), 'the later waiter holds its slot and its memory').toEqual({ 'cpu.slot': 1, mem: LATER_MB });
    const still = await w.poll(head, 'HEAD');
    expect(still.status, `the head waiter still waits for memory: ${show(still)}`).toBe('waiting');
    expect(await w.holds('HEAD'), 'and holds nothing while it waits').toEqual({});
    availableMb = 4000;
    const started = await w.poll(head, 'HEAD');
    expect(started.status, `once ${availableMb} MB is available, the head waiter starts: ${show(started)}`).toBe('granted');
    expect(await w.holds('HEAD'), 'the head waiter holds its slot and its memory').toEqual({ 'cpu.slot': 1, mem: HEAD_MB });
  } finally {
    await w.close();
  }
}, 120_000);

it(`${AC} under a continuing stream of later waiters that fit, the head waiter is passed only a bounded number of times: it starts once memory frees, within ${STREAM} arrivals`, async () => {
  const w = await openWorld();
  try {
    const running: Reply[] = [];
    let headRuns = false;
    w.available = () => HEAD_MB - LATER_MB * running.length - (headRuns ? HEAD_MB : 0);
    const first = await w.join('LATER0', 'later build 0');
    expect(first.status, `with the queue empty and ${HEAD_MB} MB available, a ${LATER_MB} MB command starts: ${show(first)}`).toBe('granted');
    running.push(first);
    const head = await w.join('HEAD', 'head build');
    expect(head.status, `the head waiter, admitted on ${HEAD_MB} MB with ${w.available()} MB available, waits: ${show(head)}`).toBe('waiting');
    const held: { who: string; reply: Reply }[] = [];
    let passes = 0;
    let last = head;
    for (let i = 1; i <= STREAM && !headRuns; i++) {
      w.advance(STEP_MS);
      const who = `LATER${i}`;
      const reply = await w.join(who, `later build ${i}`);
      if (i === 1) expect(reply.status, `a later waiter admitted on ${LATER_MB} MB, with ${w.available()} MB available and slots free, starts while the head waiter can't be admitted on its ${HEAD_MB} MB: ${show(reply)}`).toBe('granted');
      if (reply.status === 'granted') {
        passes++;
        running.push(reply);
      } else held.push({ who, reply });
      const oldest = running.shift();
      if (oldest) await w.end(oldest);
      for (const h of [...held]) {
        const again = await w.poll(h.reply, h.who);
        if (again.status !== 'granted') continue;
        passes++;
        running.push(again);
        held.splice(held.indexOf(h), 1);
      }
      last = await w.poll(head, 'HEAD');
      headRuns = last.status === 'granted';
    }
    expect(passes, 'the head waiter was passed at least once').toBeGreaterThan(0);
    expect(last.status, `the head waiter starts within ${STREAM} arrivals of later waiters that fit, each arriving before the one running ends; it was passed ${passes} times and still waits: ${show(last)}`).toBe('granted');
    expect(await w.holds('HEAD'), 'the head waiter holds its slot and its memory').toEqual({ 'cpu.slot': 1, mem: HEAD_MB });
    expect(running, 'no later waiter runs beside it: the memory it needed was free').toEqual([]);
    await w.end(last);
    headRuns = false;
    for (const h of held) {
      const reply = await w.poll(h.reply, h.who);
      expect(reply.status, `once the head waiter has ended, ${h.who}, which waited behind it, starts: ${show(reply)}`).toBe('granted');
      await w.end(reply);
    }
  } finally {
    await w.close();
  }
}, 120_000);
