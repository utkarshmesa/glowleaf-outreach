import { after } from 'next/server';
import { parseRoster } from '@/lib/roster/parse';
import { createRun } from '@/lib/db';
import { startRun } from '@/lib/apply';
import { rejectionEmail } from '@/lib/email/format';
import { sendEmail } from '@/lib/email/send';

// startRun runs in after(): offers go out after the response, within this route's max duration.
export const maxDuration = 300;

const MAX_BYTES = 4 * 1024 * 1024;
const fail = (status: number, code: string, message: string) => Response.json({ ok: false, errors: [{ code, message }] }, { status });

export async function POST(req: Request) {
  try {
    let buf: ArrayBuffer;
    let fast = new URL(req.url).searchParams.get('fast') === '1';
    if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
      const form = await req.formData();
      const file = [...form.values()].find((v): v is File => v instanceof File); // any field name
      if (!file) return fail(400, 'NO_FILE', 'Attach the roster .xlsx file.');
      if (file.size > MAX_BYTES) return fail(413, 'FILE_TOO_LARGE', 'The file is larger than 4 MB.');
      buf = await file.arrayBuffer();
      fast ||= form.get('fast') === '1';
    } else {
      buf = await req.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) return fail(413, 'FILE_TOO_LARGE', 'The file is larger than 4 MB.');
    }
    if (buf.byteLength === 0) return fail(400, 'NO_FILE', 'The upload was empty. Attach the roster .xlsx file.');

    const parsed = await parseRoster(buf);
    if (!parsed.ok) {
      // Nothing goes to creators. Tell any manager we could read what is wrong.
      const e = rejectionEmail(parsed.errors);
      after(() =>
        Promise.allSettled(
          parsed.managerEmails.map((to) => sendEmail({ ...e, to, idempotencyKey: `reject:${crypto.randomUUID()}`, runId: 'rejected', kind: 'rejection' })),
        ),
      );
      return Response.json({ ok: false, errors: parsed.errors }, { status: 400 });
    }

    const { runId } = await createRun(parsed.roster, { fast });
    after(() => startRun(runId));
    const fee = new Map(parsed.roster.creators.map((c) => [c.creator_id, c.standard_fee]));
    return Response.json({
      ok: true,
      run_id: runId,
      status_url: `/runs/${runId}`,
      invitations: parsed.roster.invitations.map((i) => ({ invite_id: i.invite_id, creator_id: i.creator_id, offered_fee: fee.get(i.creator_id) })),
    });
  } catch (err) {
    console.error('upload failed', err);
    return fail(500, 'INTERNAL', 'Something went wrong while processing the file. No emails were sent.');
  }
}
