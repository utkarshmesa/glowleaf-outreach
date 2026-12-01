import { Suspense } from 'react';
import Link from 'next/link';
import { Live } from './live';

// Cache Components: the run id is request data, so it is read inside a Suspense boundary.
async function RunBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Live runId={id} />;
}

export default function RunPage({ params }: PageProps<'/runs/[id]'>) {
  return (
    <div className="frame">
      <header className="bar">
        <Link className="wordmark" href="/">
          <span className="leaf" aria-hidden="true" />
          Glowleaf
        </Link>
        <Link className="quiet" href="/">
          Upload another roster
        </Link>
      </header>
      <main className="run">
        <Suspense fallback={<p className="note">Opening the run…</p>}>
          <RunBody params={params} />
        </Suspense>
      </main>
    </div>
  );
}
