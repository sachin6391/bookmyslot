"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { Button, Modal } from "./ui";

interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

/**
 * Promise-based replacement for window.confirm with our own accessible modal.
 * `const ok = await confirm({...})`, and render `{dialog}` somewhere in the component.
 */
export function useConfirm() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => {
    setOptions(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOptions(null);
  };

  const dialog = options && (
    <Modal
      title={options.title}
      size="sm"
      onClose={() => close(false)}
      footer={
        <>
          <Button variant="secondary" onClick={() => close(false)}>{options.cancelLabel ?? "Keep it"}</Button>
          <Button variant={options.danger ? "danger" : "primary"} onClick={() => close(true)}>
            {options.confirmLabel ?? "Confirm"}
          </Button>
        </>
      }
    >
      {options.message && <div className="text-sm text-slate-600">{options.message}</div>}
    </Modal>
  );

  return { confirm, dialog };
}
