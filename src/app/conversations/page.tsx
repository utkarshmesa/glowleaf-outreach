import type { Metadata } from 'next';
import { SiteHeader } from '../site-header';
import { Inbox } from './inbox';

export const metadata: Metadata = { title: 'Glowleaf conversations' };

export default function ConversationsPage() {
  return (
    <div className="frame">
      <SiteHeader current="conversations" />
      <main className="run">
        <Inbox />
      </main>
    </div>
  );
}
