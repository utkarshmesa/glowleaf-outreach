import Link from 'next/link';

/** Wordmark, the conversations inbox, and the roster template. Same on every screen. */
export function SiteHeader({ current }: { current?: 'home' | 'conversations' | 'run' }) {
  return (
    <header className="bar">
      <Link className="wordmark" href="/">
        <span className="leaf" aria-hidden="true" />
        Glowleaf
      </Link>
      <nav className="nav" aria-label="Main">
        <Link href="/" aria-current={current === 'home' ? 'page' : undefined}>
          New outreach
        </Link>
        <Link href="/conversations" aria-current={current === 'conversations' ? 'page' : undefined}>
          Conversations
        </Link>
        <a href="/Glowleaf_Input_Template.xlsx" download>
          Roster template
        </a>
      </nav>
    </header>
  );
}
