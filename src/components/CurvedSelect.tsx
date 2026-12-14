import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface CurvedSelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface CurvedSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: CurvedSelectOption[];
  icon?: React.ReactNode;
  placeholder?: string;
  disabled?: boolean;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  ariaLabel?: string;
  title?: string;
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
}

const CurvedSelect: React.FC<CurvedSelectProps> = ({
  value,
  onChange,
  options,
  icon,
  placeholder = 'Select...',
  disabled = false,
  align = 'left',
  size = 'md',
  ariaLabel,
  title,
  className = '',
  buttonClassName = '',
  menuClassName = '',
}) => {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [resolvedAlign, setResolvedAlign] = useState<'left' | 'right'>(align);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const toggleOpen = () => {
    if (disabled) return;
    if (!open && rootRef.current) {
      const rect = rootRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 240 && rect.top > 240);

      // Prevent dropdown menu from overflowing off mobile/tablet left or right viewport edges
      const estimatedMenuWidth = Math.min(window.innerWidth * 0.88, 300);
      if (align === 'right' && rect.right < estimatedMenuWidth && window.innerWidth - rect.left >= rect.right) {
        setResolvedAlign('left');
      } else if (align === 'left' && window.innerWidth - rect.left < estimatedMenuWidth && rect.right >= window.innerWidth - rect.left) {
        setResolvedAlign('right');
      } else {
        setResolvedAlign(align);
      }
    }
    setOpen((prev) => !prev);
  };

  const triggerSizing =
    size === 'sm'
      ? 'rounded-full px-3 py-1.5 text-xs gap-1.5'
      : 'rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] gap-2';

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={toggleOpen}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        title={title}
        className={`w-full flex items-center justify-between bg-slate-950/90 hover:bg-slate-900 border ${
          open
            ? 'border-indigo-500 ring-2 ring-indigo-500/30'
            : 'border-slate-700/80 hover:border-slate-600'
        } font-bold text-slate-100 transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm ${triggerSizing} ${buttonClassName}`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {icon && <span className="shrink-0 flex items-center">{icon}</span>}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-indigo-400' : ''
          }`}
        />
      </button>

      {open && (
        <div
          id={listId}
          role="listbox"
          className={`absolute z-50 ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } ${
            resolvedAlign === 'right' ? 'right-0' : 'left-0'
          } min-w-full w-max max-w-[min(88vw,340px)] max-h-64 overflow-y-auto rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-slate-700/85 shadow-2xl shadow-black/75 p-1.5 space-y-0.5 ${menuClassName}`}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-indigo-600/25 text-white border border-indigo-500/45'
                    : 'text-slate-300 hover:bg-slate-800/85 hover:text-white border border-transparent'
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate">{opt.label}</span>
                  {opt.sublabel && (
                    <span className="block text-[10px] font-medium text-slate-400 truncate mt-0.5">
                      {opt.sublabel}
                    </span>
                  )}
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CurvedSelect;
