// The homepage, set as an offering memo. Exhibit B's figures come from The Skyline's own engine: once here, when the
// site is built, and again in the browser for the visitor's date. Exhibit A computes from the capital stack engine.
import { skylineFigures } from '@/lib/exhibits/skyline.ts';
import { Colophon, Cover, Exhibits, Letterhead, NextStep, Record, Summary } from '@/components/memo/Sections';
import s from '@/components/memo/memo.module.css';

export const dynamic = 'force-static';

export default function Home() {
  const waterfall = skylineFigures();
  return (
    <div className={s.page}>
      <a className={s.skip} href="#summary">Skip to the summary</a>
      <Letterhead />
      <main>
        <Cover />
        <div className={s.wrap}>
          <Summary />
          <Exhibits waterfall={waterfall} />
          <Record />
          <NextStep />
        </div>
      </main>
      <Colophon />
    </div>
  );
}
