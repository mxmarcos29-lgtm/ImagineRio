export default function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo-mark">
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <path d="M6 18c2.5-2.4 5-2.4 7.5 0s5 2.4 7.5 0 3.5-2 5-1" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M6 23c2.5-2.4 5-2.4 7.5 0s5 2.4 7.5 0 3.5-2 5-1" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity=".55" />
      <circle cx="22" cy="10" r="3.4" fill="#ff6b3d" />
    </svg>
  );
}
