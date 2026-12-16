/**
 * walletProvider — connection state must never lie.
 * A stale "connected" address after the wallet locks would let the UI keep
 * offering money actions that can no longer be signed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { walletProvider } from '../lib/walletProvider';

type Handler = (value: unknown) => void;

const installFakeWallet = () => {
  const handlers = new Map<string, Handler[]>();
  const fake = {
    request: vi.fn(async ({ method }: { method: string }) => {
      if (method === 'eth_requestAccounts') return ['0x1111111111111111111111111111111111111111'];
      if (method === 'eth_chainId') return '0x13882'; // 80002
      throw new Error(`unexpected method ${method}`);
    }),
    on: (event: string, handler: Handler) => {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
    },
    removeListener: (event: string, handler: Handler) => {
      const list = handlers.get(event) ?? [];
      handlers.set(
        event,
        list.filter((h) => h !== handler),
      );
    },
    emit: (event: string, value: unknown) => {
      for (const h of handlers.get(event) ?? []) h(value);
    },
  };
  (window as unknown as { ethereum: typeof fake }).ethereum = fake;
  return fake;
};

beforeEach(() => {
  walletProvider.disconnect();
});

afterEach(() => {
  walletProvider.disconnect();
  delete (window as unknown as { ethereum?: unknown }).ethereum;
});

describe('walletProvider', () => {
  it('refuses to pretend a wallet exists when none does', async () => {
    await expect(walletProvider.connectInjected()).rejects.toThrow(
      'No wallet found in this browser.',
    );
    expect(walletProvider.getSnapshot().address).toBeNull();
  });

  it('connects, reports address + chain, and disconnects honestly', async () => {
    const fake = installFakeWallet();
    await walletProvider.connectInjected();

    const state = walletProvider.getSnapshot();
    expect(state.address).toBe('0x1111111111111111111111111111111111111111');
    expect(state.chainId).toBe(80002);
    expect(state.error).toBeNull();
    expect(walletProvider.getActiveEip1193Provider()).toBe(fake);

    walletProvider.disconnect();
    expect(walletProvider.getSnapshot().address).toBeNull();
    expect(walletProvider.getActiveEip1193Provider()).toBeNull();
  });

  it('drops to disconnected when the wallet locks / removes accounts', async () => {
    const fake = installFakeWallet();
    await walletProvider.connectInjected();
    expect(walletProvider.getSnapshot().address).not.toBeNull();

    fake.emit('accountsChanged', []);
    expect(walletProvider.getSnapshot().address).toBeNull();
  });

  it('tracks chain switches so the UI can warn before signing', async () => {
    const fake = installFakeWallet();
    await walletProvider.connectInjected();
    expect(walletProvider.getSnapshot().chainId).toBe(80002);

    fake.emit('chainChanged', '0x1'); // Ethereum mainnet
    expect(walletProvider.getSnapshot().chainId).toBe(1);
  });

  it('surfaces the wallet rejection message verbatim', async () => {
    (window as unknown as { ethereum: unknown }).ethereum = {
      request: vi.fn(async () => {
        throw new Error('User rejected the request.');
      }),
    };
    await expect(walletProvider.connectInjected()).rejects.toThrow(
      'User rejected the request.',
    );
    expect(walletProvider.getSnapshot().error).toBe('User rejected the request.');
    expect(walletProvider.getSnapshot().address).toBeNull();
  });
});
