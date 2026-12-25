import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center bg-white px-6 text-ink">
      <div className="mx-auto w-full max-w-xl border-t-2 border-navy pt-5">
        <p className="text-sm text-muted">Error 404</p>
        <h1 className="mt-1 font-serif text-4xl font-semibold leading-tight text-navy">This page is not on file</h1>
        <p className="mt-4 leading-relaxed">
          The page you asked for does not exist or has been removed. The exhibits and everything else are on the homepage.
        </p>
        <Link
          href="/"
          className="mt-8 inline-flex min-h-[44px] items-center rounded-sm bg-navy px-5 font-medium text-white transition-colors hover:bg-[#0b2f63]"
        >
          Go to the homepage
        </Link>
      </div>
    </main>
  );
}
