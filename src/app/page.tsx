import { UploadForm } from './upload-form';

export default function Home() {
  return (
    <main className="narrow">
      <h1>Glowleaf creator outreach</h1>
      <p className="lede">
        Upload the campaign roster. Every creator gets their standard fee offer by email, and you&apos;ll get one summary within 2 hours.
      </p>
      <UploadForm />
    </main>
  );
}
