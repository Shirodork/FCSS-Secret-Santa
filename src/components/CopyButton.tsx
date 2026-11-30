import { Check, Copy } from "@phosphor-icons/react";
import { t } from "i18next";
import { useState } from "react";

interface CopyButtonProps {
  textToCopy: string | (() => Promise<string>);
  className?: string;
  children?: React.ReactNode;
  disabled?: boolean;
  onError?: () => void;
}

export function CopyButton({ textToCopy, className = "", children, disabled = false, onError }: CopyButtonProps) {
  const [isCopied, setIsCopied] = useState(false);
  const [isCopying, setIsCopying] = useState(false);

  const handleCopy = async () => {
    if (disabled || isCopying) return;
    setIsCopying(true); setIsCopied(false);
    try {
      const textPromise = typeof textToCopy === 'function' ? textToCopy() : Promise.resolve(textToCopy);
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': textPromise.then(text => new Blob([text], { type: 'text/plain' })) })]);
      } else {
        await navigator.clipboard.writeText(await textPromise);
      }
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch { onError?.(); }
    finally { setIsCopying(false); }
};

  return (
    <button
      onClick={handleCopy}
      type="button"
      disabled={disabled || isCopying}
      aria-busy={isCopying}
      className={`${className} relative disabled:opacity-50 disabled:cursor-not-allowed`}
    >
      <span aria-hidden={!isCopied} className={`
        absolute inset-0 flex items-center justify-center gap-2
        transition-all duration-300 
        ${isCopied ? 'opacity-100 transform translate-y-0' : 'opacity-0 transform -translate-y-2'}
      `}>
        <Check size={20} weight="bold" />
        {t('links.linkCopied')}
      </span>

      <span aria-hidden={isCopied} className={`
        flex items-center justify-center gap-2
        transition-all duration-300
        ${isCopied ? 'opacity-0 transform translate-y-2' : 'opacity-100 transform translate-y-0'}
      `}>
        <Copy size={20} weight="bold" />
        {isCopying ? t('links.copyBusy') : children}
      </span>
    </button>
  );
}
