/**
 * Spark Duel — ConnectWallet (skeleton, rebuilt clean).
 *
 * PULSAR's 1407-line ConnectWallet pulled the whole game store, Firebase
 * identity, WalletConnect sessions and server login. This rebuild keeps only
 * the wallet skeleton that the money path needs:
 *   - EIP-6963 discovery (every installed wallet, no hardcoded list)
 *   - connect → show address → wrong-network guard hint → local disconnect
 *   - modal a11y (focus trap, Escape, focus restore) from lib/useModalA11y
 *
 * WalletConnect deep-linking, SIWE and server sessions are NOT here yet —
 * each lands later with its own audit card (docs/audit-protocol.md rule 1).
 */

import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Copy, ExternalLink, Unplug, Wallet } from 'lucide-react';
import { walletProvider } from '../lib/walletProvider';
import { CHAIN, explorerAddressUrl } from '../lib/chain';
import { modalDialogProps, useModalA11y } from '../lib/useModalA11y';
import { cn } from '../lib/utils';
import { useLanguage } from '../i18n/LanguageContext';
import { sounds } from '../lib/sound';

function useWalletState() {
  return useSyncExternalStore(
    (cb) => walletProvider.subscribe(cb),
    () => walletProvider.getSnapshot(),
    () => walletProvider.getSnapshot(),
  );
}

const shorten = (address: string): string =>
  `${address.slice(0, 6)}…${address.slice(-4)}`;

interface ConnectWalletProps {
  compact?: boolean;
}

export const ConnectWallet: React.FC<ConnectWalletProps> = ({ compact = false }) => {
  const { t } = useLanguage();
  const wallet = useWalletState();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = `wallet-title-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  useModalA11y(open, () => setOpen(false), dialogRef);

  // Reset transient UI state whenever the modal closes.
  useEffect(() => {
    if (!open) {
      setCopied(false);
      setLocalError(null);
    }
  }, [open]);

  const wrongNetwork = wallet.address !== null && wallet.chainId !== null && wallet.chainId !== CHAIN.chainId;

  const handlePick = async (detail: import('../lib/eip6963').EIP6963ProviderDetail) => {
    setLocalError(null);
    try {
      await walletProvider.connectWith(detail);
      sounds.playMatchFound();
      setOpen(false);
    } catch (err) {
      // Verbatim — the wallet's own rejection text is the honest message.
      setLocalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleInjected = async () => {
    setLocalError(null);
    try {
      await walletProvider.connectInjected();
      sounds.playMatchFound();
      setOpen(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDisconnect = () => {
    walletProvider.disconnect();
    sounds.playClick();
    setOpen(false);
  };

  const copyAddress = async () => {
    if (!wallet.address) return;
    try {
      await navigator.clipboard.writeText(wallet.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be denied; the explorer link below is the fallback.
    }
  };

  const button = wallet.address ? (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 h-8',
        'text-[11px] font-semibold text-zinc-200 hover:bg-white/[0.08] transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60',
        wrongNetwork && 'border-amber-400/40 text-amber-200',
      )}
      title={wrongNetwork ? t('walletWrongNetwork') : wallet.address}
    >
      <span
        data-wallet-address="true"
        className="font-mono tabular-nums"
        dir="ltr"
        style={{ direction: 'ltr' }}
      >
        {shorten(wallet.address)}
      </span>
      <ChevronDown className="w-3 h-3 opacity-60" />
    </button>
  ) : (
    <button
      type="button"
      onClick={() => setOpen(true)}
      disabled={wallet.connecting}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full h-8 px-3',
        'bg-white text-black text-[11px] font-semibold hover:bg-zinc-200 transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60',
        wallet.connecting && 'opacity-60 pointer-events-none',
      )}
    >
      <Wallet className="w-3.5 h-3.5" />
      {wallet.connecting ? t('walletConnecting') : compact ? t('walletConnect') : t('walletConnect')}
    </button>
  );

  const wallets = walletProvider.getDiscoveredWallets();
  const hasInjected = typeof window !== 'undefined' && 'ethereum' in window;

  return (
    <>
      {button}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-3"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setOpen(false);
                }}
              >
                <motion.div
                  ref={dialogRef}
                  {...modalDialogProps(titleId)}
                  initial={{ opacity: 0, y: 16, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.98 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="linear-card-elevated w-full max-w-sm rounded-2xl p-4 relative"
                >
                  <div className="flex items-center justify-between mb-3">
                    <h2 id={titleId} className="text-sm font-bold text-white">
                      {wallet.address ? t('walletConnected') : t('walletPickTitle')}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label={t('walletClose')}
                      className="text-zinc-400 hover:text-white text-lg leading-none px-1 focus:outline-none"
                    >
                      ×
                    </button>
                  </div>

                  {wallet.address ? (
                    <div className="space-y-3">
                      <div className="linear-card rounded-xl p-3 flex items-center justify-between gap-2">
                        <span
                          data-wallet-address="true"
                          className="font-mono text-xs text-zinc-200 truncate"
                          dir="ltr"
                          style={{ direction: 'ltr' }}
                        >
                          {wallet.address}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={copyAddress}
                            aria-label="Copy address"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 focus:outline-none"
                          >
                            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                          <a
                            href={explorerAddressUrl(wallet.address)}
                            target="_blank"
                            rel="noreferrer noopener"
                            aria-label="View on explorer"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 focus:outline-none"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>

                      {wrongNetwork && (
                        <p className="text-[11px] text-amber-300 leading-relaxed">
                          {t('walletWrongNetwork')} — {CHAIN.name} ({CHAIN.chainId})
                        </p>
                      )}

                      <button type="button" onClick={handleDisconnect} className="btn-secondary w-full h-9 inline-flex items-center justify-center gap-1.5">
                        <Unplug className="w-3.5 h-3.5" />
                        {t('walletDisconnect')}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {wallets.length > 0 ? (
                        wallets.map((detail) => (
                          <button
                            key={detail.info.rdns}
                            type="button"
                            onClick={() => handlePick(detail)}
                            className="btn-secondary w-full h-11 inline-flex items-center gap-2.5 px-3 justify-start"
                          >
                            <img
                              src={detail.info.icon}
                              alt=""
                              width={20}
                              height={20}
                              className="rounded-md shrink-0"
                            />
                            <span className="text-xs font-semibold text-zinc-100">{detail.info.name}</span>
                          </button>
                        ))
                      ) : hasInjected ? (
                        <button type="button" onClick={handleInjected} className="btn-secondary w-full h-11 inline-flex items-center gap-2.5 px-3 justify-start">
                          <Wallet className="w-4 h-4 text-zinc-300" />
                          <span className="text-xs font-semibold text-zinc-100">Browser wallet</span>
                        </button>
                      ) : (
                        <p className="text-xs text-zinc-400 py-3 text-center">{t('walletNoProvider')}</p>
                      )}

                      {(localError || wallet.error) && (
                        <p className="text-[11px] text-red-300 leading-relaxed break-all" role="alert">
                          {localError || wallet.error}
                        </p>
                      )}
                    </div>
                  )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
};
