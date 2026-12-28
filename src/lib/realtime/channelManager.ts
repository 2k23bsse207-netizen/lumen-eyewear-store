'use client';

import type PusherClient from 'pusher-js';
import type { Channel } from 'pusher-js';

const channelRefCounts = new WeakMap<PusherClient, Map<string, number>>();

function getCountsForClient(client: PusherClient): Map<string, number> {
  let counts = channelRefCounts.get(client);
  if (!counts) {
    counts = new Map<string, number>();
    channelRefCounts.set(client, counts);
  }
  return counts;
}

/**
 * Reference-counted Pusher channel subscription helper so multiple hooks
 * listening on the same channel (e.g. `private-admin-ops`, `private-user-*`)
 * never prematurely unsubscribe one another on unmount.
 */
export function acquireSharedChannel(
  client: PusherClient,
  channelName: string
): { channel: Channel; release: () => void } {
  const counts = getCountsForClient(client);
  const channel = client.subscribe(channelName);
  const current = counts.get(channelName) ?? 0;
  counts.set(channelName, current + 1);
  let released = false;

  return {
    channel,
    release: () => {
      if (released) return;
      released = true;
      const latest = counts.get(channelName) ?? 1;
      if (latest <= 1) {
        counts.delete(channelName);
        client.unsubscribe(channelName);
      } else {
        counts.set(channelName, latest - 1);
      }
    },
  };
}
