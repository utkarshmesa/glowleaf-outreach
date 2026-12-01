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
    <main>
      <p>
        <Link href="/">Upload another roster</Link>
      </p>
      <Suspense fallback={<p>Loading run…</p>}>
        <RunBody params={params} />
      </Suspense>
    </main>
  );
}
