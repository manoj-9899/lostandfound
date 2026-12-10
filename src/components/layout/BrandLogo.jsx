import { Link } from 'react-router-dom';

export default function BrandLogo({ to = '/', compact = false, iconOnly = false }) {
  return (
    <Link
      to={to}
      aria-label={iconOnly ? 'CampusLedger Home' : undefined}
      className={`ll-btn ll-icon inline-flex items-center justify-center ${
        iconOnly
          ? 'min-h-[44px] min-w-[44px]'
          : compact
            ? 'min-h-[44px] gap-2'
            : 'gap-2.5'
      } text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 rounded-lg`}
    >
      <span
        className={`inline-flex ${
          iconOnly
            ? 'h-9 w-9 rounded-xl shadow-2xs'
            : compact
              ? 'h-7 w-7 rounded-md'
              : 'h-8 w-8 rounded-lg'
        } items-center justify-center bg-blue-700 text-white shrink-0 transition-transform duration-150`}
        aria-hidden="true"
      >
        <svg
          width={iconOnly ? '19' : compact ? '15' : '18'}
          height={iconOnly ? '19' : compact ? '15' : '18'}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      </span>
      {!iconOnly && (
        <span
          className={`font-display ${
            compact ? 'text-base' : 'text-lg'
          } font-bold tracking-tight`}
        >
          CampusLedger
        </span>
      )}
    </Link>
  );
}
