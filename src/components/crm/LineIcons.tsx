/** Íconos de línea (trazo 2 px) usados por el Smart Optimizer y los precios. */
function Svg({ size, children }: { size: number; children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function PencilIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </Svg>
  );
}

export function TrashIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
    </Svg>
  );
}

export function TagIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </Svg>
  );
}

export function CheckIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M5 12l5 5L20 7" />
    </Svg>
  );
}

export function CloseIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  );
}

export function RulerIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M3 17 17 3l4 4L7 21Z" />
      <path d="M7 13l2 2M10 10l2 2M13 7l2 2" />
    </Svg>
  );
}

export function PlusIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </Svg>
  );
}

export function ImageIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </Svg>
  );
}

export function ArrowUpIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="m18 15-6-6-6 6" />
    </Svg>
  );
}

export function ArrowDownIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

export function SlidersIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </Svg>
  );
}

export function SearchIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </Svg>
  );
}

export function BellIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9Z" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0" />
    </Svg>
  );
}

export function AlarmIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="13" r="7.5" />
      <path d="M12 9v4l2.5 2M3 6l3-3M21 6l-3-3" />
    </Svg>
  );
}

export function HelpIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.3 9.2a2.8 2.8 0 0 1 5.4.9c0 1.9-2.7 2.4-2.7 4M12 17.2v.1" />
    </Svg>
  );
}

export function SyncIcon({ size = 15 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M20 11a8 8 0 0 0-14.3-4L4 9M4 4v5h5" />
      <path d="M4 13a8 8 0 0 0 14.3 4l1.7-2M20 20v-5h-5" />
    </Svg>
  );
}
