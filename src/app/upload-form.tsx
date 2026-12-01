'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type ApiError = { code: string; message: string };

export function UploadForm() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [errors, setErrors] = useState<ApiError[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors(null);
    if (!input.current?.files?.length) {
      setErrors([{ code: 'NO_FILE', message: 'Choose the roster .xlsx file first.' }]);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: new FormData(e.currentTarget) });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        router.push(body.status_url);
        return;
      }
      setErrors(body?.errors ?? [{ code: 'UNKNOWN', message: `The upload failed (HTTP ${res.status}).` }]);
    } catch {
      setErrors([{ code: 'NETWORK', message: 'Could not reach the server. Check your connection and try again.' }]);
    }
    setBusy(false);
  }

  function onDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length && input.current) {
      input.current.files = e.dataTransfer.files;
      setFileName(e.dataTransfer.files[0].name);
      setErrors(null);
    }
  }

  return (
    <form className="upload" onSubmit={onSubmit} noValidate>
      <label
        className={`drop${over ? ' over' : ''}${fileName ? ' has-file' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <strong>{fileName ?? 'Drop the roster here, or choose a file'}</strong>
        <span className="muted">{fileName ? 'Ready to upload.' : 'Excel workbook (.xlsx) with Creators and Invitations sheets'}</span>
        <input
          ref={input}
          type="file"
          name="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => {
            setFileName(e.target.files?.[0]?.name ?? null);
            setErrors(null);
          }}
        />
      </label>

      {errors && (
        <div className="errors" role="alert">
          <p>Nothing was sent to creators. Fix these and upload again:</p>
          <ul>
            {errors.map((e, k) => (
              <li key={k}>{e.message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="row">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Uploading…' : 'Upload roster'}
        </button>
        <label className="check">
          <input type="checkbox" name="fast" value="1" />
          Fast demo timing
        </label>
      </div>
    </form>
  );
}
