import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { Button } from './ui/Button.js';

const PANEL_WIDTH_PX = 300;

interface ToolbarPanelProps {
  /** What the toolbar button shows. */
  label: ReactNode;
  title: string;
  buttonTestId: string;
  panelTestId: string;
  /** The panel's content; mounted only while open, so its effects run only then. */
  children: ReactNode;
}

/**
 * mptl fork: the shell of a bottom-toolbar button with its panel (Quota, RAM
 * máy): the button toggles a panel portalled above the character labels
 * (z 41–43), anchored to the button, closed by a press outside both.
 */
export function ToolbarPanel({
  label,
  title,
  buttonTestId,
  panelTestId,
  children,
}: ToolbarPanelProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<{ left: number; bottom: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPress = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <Button
        onClick={() => {
          const r = ref.current?.getBoundingClientRect();
          if (r) setAnchor({ left: r.left, bottom: window.innerHeight - r.top + 8 });
          setOpen(!open);
        }}
        title={title}
        data-testid={buttonTestId}
        variant={open ? 'active' : 'default'}
      >
        {label}
      </Button>
      {open &&
        anchor &&
        createPortal(
          <div
            ref={panelRef}
            className="fixed z-50 w-[300px] max-w-[calc(100vw-32px)] flex flex-col gap-4 p-6 bg-bg border-2 border-border shadow-pixel text-sm break-words"
            style={{
              left: Math.max(8, Math.min(anchor.left, window.innerWidth - PANEL_WIDTH_PX - 8)),
              bottom: anchor.bottom,
            }}
            data-testid={panelTestId}
          >
            {children}
          </div>,
          document.body,
        )}
    </div>
  );
}
