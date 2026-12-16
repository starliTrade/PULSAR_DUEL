/**
 * Spark Duel — minimal wallet provider manager (new, clean).
 *
 * PULSAR's `realWeb3.ts` (1928 lines) mixed wallet connection with Firebase
 * identity, username checks, friend search and old matchmaking sessions.
 * None of that belongs in the new core, but `escrowFlow.ts` needs exactly one
 * thing from it: `getActiveEip1193Provider()` — the EIP-1193 provider that
 * signs money transactions.
 *
 * This file is that seam, plus just enough connection state for the UI:
 *   - EIP-6963 multi-wallet discovery (reuses lib/eip6963.ts)
 *   - eth_requestAccounts connect / local disconnect
 *   - accountsChanged / chainChanged tracking
 *
 * Deliberately NOT here (transferred later, each with its own audit card):
 * WalletConnect sessions, SIWE login, server sessions, identity lock.
 */

import { eip6963Manager, type EIP6963ProviderDetail } from './eip6963';

export interface WalletState {
  /** Checksummed-ish address as reported by the wallet (0x…), or null. */
  address: string | null;
  /** Numeric chain id the wallet is currently on, or null. */
  chainId: number | null;
  /** True while an eth_requestAccounts call is in flight. */
  connecting: boolean;
  /** Last connection error, verbatim (UI shows it as-is — no swallowing). */
  error: string | null;
}

const DISCONNECTED: WalletState = {
  address: null,
  chainId: null,
  connecting: false,
  error: null,
};

type Listener = (state: WalletState) => void;

interface Eip1193Like {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
  on?(event: string, handler: (value: unknown) => void): void;
  removeListener?(event: string, handler: (value: unknown) => void): void;
}

class WalletProviderManager {
  private state: WalletState = { ...DISCONNECTED };
  private listeners = new Set<Listener>();
  private active: Eip1193Like | null = null;
  private activeRdns: string | null = null;
  private boundHandlers: Array<[string, (value: unknown) => void]> = [];

  /** The provider money transactions must be signed through (escrowFlow). */
  public getActiveEip1193Provider(): Eip1193Like | null {
    return this.active;
  }

  public getSnapshot(): WalletState {
    return this.state;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Every injected wallet announced via EIP-6963 (MetaMask, Rabby, …). */
  public getDiscoveredWallets(): EIP6963ProviderDetail[] {
    return eip6963Manager.getProviders();
  }

  /**
   * Connect through a specific EIP-6963 wallet.
   * Throws verbatim wallet errors — the UI must surface them, not map them
   * to a friendly lie (PULSAR audit rule: never fabricate success).
   */
  public async connectWith(detail: EIP6963ProviderDetail): Promise<void> {
    await this.connect(detail.provider, detail.info.rdns);
  }

  /**
   * Connect through the legacy injected provider (window.ethereum) when the
   * browser exposes nothing via EIP-6963.
   */
  public async connectInjected(): Promise<void> {
    const injected = (globalThis as { ethereum?: Eip1193Like }).ethereum;
    if (!injected) {
      throw new Error('No wallet found in this browser.');
    }
    await this.connect(injected, 'injected');
  }

  private async connect(provider: Eip1193Like, rdns: string): Promise<void> {
    this.patch({ connecting: true, error: null });
    try {
      const accounts = (await provider.request({
        method: 'eth_requestAccounts',
      })) as string[];
      if (!accounts || accounts.length === 0) {
        throw new Error('The wallet returned no accounts.');
      }
      this.attach(provider, rdns);

      let chainId: number | null = null;
      try {
        const raw = (await provider.request({ method: 'eth_chainId' })) as string;
        chainId = Number.parseInt(raw, 16);
      } catch {
        // chainId is informational here; escrowFlow re-reads and enforces it
        // before ANY money transaction (ensureCorrectChain).
      }

      this.active = provider;
      this.activeRdns = rdns;
      this.patch({ address: accounts[0], chainId, connecting: false, error: null });
    } catch (err) {
      this.patch({
        connecting: false,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  /**
   * Local disconnect. A browser wallet cannot be force-logged-out from a dapp;
   * this only forgets the app's state (and stops listening). Honest by design:
   * the account stays connected inside the wallet extension itself.
   */
  public disconnect(): void {
    this.detach();
    this.active = null;
    this.activeRdns = null;
    this.state = { ...DISCONNECTED };
    this.emit();
  }

  private attach(provider: Eip1193Like, rdns: string): void {
    if (!provider.on) return;
    this.detach();

    const onAccounts = (value: unknown) => {
      const accounts = Array.isArray(value) ? (value as string[]) : [];
      if (accounts.length === 0) {
        // Wallet locked / account removed — state must reflect it, or the UI
        // would keep showing a connected address that can no longer sign.
        this.disconnect();
        return;
      }
      this.patch({ address: accounts[0] });
    };
    const onChain = (value: unknown) => {
      const raw = typeof value === 'string' ? value : null;
      this.patch({ chainId: raw ? Number.parseInt(raw, 16) : null });
    };

    provider.on('accountsChanged', onAccounts);
    provider.on('chainChanged', onChain);
    this.boundHandlers = [
      ['accountsChanged', onAccounts],
      ['chainChanged', onChain],
    ];
    this.activeRdns = rdns;
  }

  private detach(): void {
    if (this.active?.removeListener && this.boundHandlers.length > 0) {
      for (const [event, handler] of this.boundHandlers) {
        this.active.removeListener(event, handler);
      }
    }
    this.boundHandlers = [];
  }

  private patch(partial: Partial<WalletState>): void {
    this.state = { ...this.state, ...partial };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}

export const walletProvider = new WalletProviderManager();
