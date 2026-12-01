import { Suspense } from 'react';
import { SiteHeader } from '../../site-header';
import { Live } from './live';

// Cache Components: the run id is request data, so it is read inside a Suspense boundary.
async function RunBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Live runId={id} />;
}

export default function RunPage({ params }: PageProps<'/runs/[id]'>) {
  return (
    <div className="frame">
      <SiteHeader current="run" />
      <main className="run">
        <Suspense fallback={<p className="note">Opening the run…</p>}>
          <RunBody params={params} />
        </Suspense>
      </main>
    </div>
  );
}
