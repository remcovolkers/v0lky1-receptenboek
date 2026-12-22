import { KeyboardEvent as ReactKeyboardEvent, ReactNode, useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface OverflowMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  active?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

interface OverflowMenuProps {
  items: OverflowMenuItem[];
  ariaLabel?: string;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

export function OverflowMenu({
  items,
  ariaLabel = 'Meer acties',
  triggerRef,
}: OverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const internalTriggerRef = useRef<HTMLButtonElement | null>(null);
  const btnRef = triggerRef ?? internalTriggerRef;
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const initialFocusEdgeRef = useRef<'first' | 'last'>('first');

  useEffect(() => {
    if (!open) return;

    const focusItemAt = (index: number) => {
      const enabled = itemRefs.current.filter(
        (el): el is HTMLButtonElement => Boolean(el && !el.disabled)
      );
      if (enabled.length === 0) return;
      const wrapped = ((index % enabled.length) + enabled.length) % enabled.length;
      enabled[wrapped].focus();
    };

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const enabled = itemRefs.current.filter(
        (el): el is HTMLButtonElement => Boolean(el && !el.disabled)
      );
      const activeIdx = enabled.findIndex((el) => el === document.activeElement);

      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        btnRef.current?.focus();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        focusItemAt(activeIdx === -1 ? 0 : activeIdx + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        focusItemAt(activeIdx === -1 ? enabled.length - 1 : activeIdx - 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        focusItemAt(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        focusItemAt(enabled.length - 1);
      } else if (event.key === 'Tab') {
        setOpen(false);
      }
    };

    itemRefs.current.length = items.length;
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    focusItemAt(initialFocusEdgeRef.current === 'last' ? items.length - 1 : 0);
    initialFocusEdgeRef.current = 'first';

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, btnRef, items.length]);

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!open && event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      initialFocusEdgeRef.current = 'first';
      setOpen(true);
    } else if (!open && event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      initialFocusEdgeRef.current = 'last';
      setOpen(true);
    }
  };

  return (
    <div ref={wrapRef} className="overflow-menu-wrap">
      <button
        ref={btnRef}
        type="button"
        className="icon-action-btn"
        aria-label={ariaLabel}
        title={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          initialFocusEdgeRef.current = 'first';
          setOpen((prev) => !prev);
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <MoreHorizontal size={20} strokeWidth={1.8} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={menuId}
          className="overflow-menu-popover"
          role="menu"
          aria-label={ariaLabel}
        >
          {items.map((item, idx) => (
            <button
              key={item.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={`overflow-menu-item${
                item.active ? ' overflow-menu-item--active' : ''
              }${item.danger ? ' overflow-menu-item--danger' : ''}`}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon && (
                <span className="overflow-menu-icon" aria-hidden="true">
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
