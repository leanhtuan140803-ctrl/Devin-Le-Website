// The homepage, set as an offering memo: a cover with my name, a short note about me and the live exhibit, then the
// summary, the exhibits, the track record, and how to reach me. Rendered on the server. Figures that come
// from a model are computed by that model's engine; the rest are facts from the data files.
import Image from 'next/image';
import { computeAll } from '@/lib/capital-stack/engine.ts';
import { defaultState } from '@/lib/capital-stack/model.ts';
import type { SkylineFigures } from '@/lib/exhibits/skyline.ts';
import { money } from '../capital-stack-cross/text';
import { CV_PATH, HEADSHOT_PATH, profile } from '@/data/profile';
import { education } from '@/data/education';
import { experience } from '@/data/experience';
import { certifications, leadership } from '@/data/leadership';
import { projects } from '@/data/projects';
import { deals } from '@/data/record';
import LiveStack from './LiveStack';
import MiniChart from './MiniChart';
import type { MiniChartKind } from './MiniChart';
import Nav from './Nav';
import StackPlate from './StackPlate';
import WaterfallPlate from './WaterfallPlate';
import s from './memo.module.css';

const CALENDLY = 'https://calendly.com/leanhtuan140803/30min';
const { contact } = profile;

const andList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs.join(''));

function Section({ id, title, lead, children }: { id: string; title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section id={id} className={s.sec} aria-labelledby={`${id}-title`}>
      <div className={s.secHead}>
        <h2 id={`${id}-title`} className={s.secTitle}>{title}</h2>
        {lead && <p className={s.secLead}>{lead}</p>}
      </div>
      <div className={s.body}>{children}</div>
    </section>
  );
}

export function Letterhead() {
  return (
    <header className={s.bar}>
      <div className={`${s.wrap} ${s.barIn}`}>
        <a className={s.brand} href="/">Devin Le</a>
        <Nav />
      </div>
    </header>
  );
}

export function Cover() {
  return (
    <section className={s.cover} aria-label="Cover">
      <div className={`${s.wrap} ${s.coverGrid}`}>
        <div>
          <h1 className={s.name}><span>{profile.name}</span></h1>
          <section id="about" className={s.coverAbout} aria-labelledby="about-title">
            <h2 id="about-title" className={s.coverAboutTitle}>About Me</h2>
            <div className={s.coverAboutBody}>
              <Image className={s.coverPortrait} src={HEADSHOT_PATH} alt="Portrait of Devin Le" width={2200} height={3300} sizes="(max-width: 420px) 100vw, 340px" priority />
              <div className={s.coverStory}>
                <p>
                  I was born and raised in Vietnam and moved to the United States in the ninth grade. Learning a new country,
                  language and school system taught me to adapt quickly and work hard.
                </p>
                <p>
                  I study economics at UT Austin. Outside class and work I run, play football and basketball, lift, and follow
                  real estate development, real estate tax and the markets closely.
                </p>
              </div>
            </div>
          </section>
          <div className={s.actions}>
            <a className={s.btn} href="#exhibits">Read the exhibits</a>
            <a className={s.link} href={CV_PATH}>Résumé (PDF)</a>
          </div>
        </div>
        <div className={s.live}>
          <LiveStack />
        </div>
      </div>
    </section>
  );
}

/** One line of the summary: a name, what it is, and at the right its dates or its link. */
function Entry({ name, role, meta, side }: { name: string; role?: string; meta?: string; side?: React.ReactNode }) {
  return (
    <li className={s.entry}>
      <div>
        <p className={s.entryName}><b>{name}</b>{role && `, ${role}`}</p>
        {meta && <p className={s.entryMeta}>{meta}</p>}
      </div>
      {side && <div className={s.entrySide}>{side}</div>}
    </li>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={s.group}>
      <h3 className={s.groupTitle}>{title}</h3>
      <ul className={s.entries}>{children}</ul>
    </div>
  );
}

/** Work first, then what backs it up. Every group is set the same way, with dates and links down the right edge. */
export function Summary() {
  const honors = education.honors.map(h => `${h.title} for ${h.detail.charAt(0).toLowerCase()}${h.detail.slice(1)}`).join('; ');
  return (
    <Section id="summary" title="Summary">
      <Group title="Positions">
        {experience.map(e => (
          <Entry key={e.company} name={e.company} role={e.position} meta={e.location}
            side={e.certificateUrl ? <>{e.period}<br /><a className={s.link} href={e.certificateUrl}>View certificate<span className={s.srOnly}>: {e.company}</span></a></> : e.period} />
        ))}
        {leadership.map(l => <Entry key={l.organization} name={l.organization} role={l.role} meta={education.institution} side={l.period} />)}
      </Group>
      <Group title="Credentials">
        {certifications.map(c => (
          <Entry key={c.name} name={c.name} meta={c.issuer}
            side={c.credentialUrl && <a className={s.link} href={c.credentialUrl}>View credential<span className={s.srOnly}>: {c.name}</span></a>} />
        ))}
      </Group>
      <Group title="Education">
        <Entry name={education.institution} meta={`${education.degree}, minors in ${education.minors.join(' and ')}`} side={`Graduating ${education.expectedGraduation}`} />
        <Entry name={`${education.gpa} GPA`} meta={honors} />
        <Entry name="Coursework" meta={education.coursework.join(', ')} />
      </Group>
      <Group title="Skills">
        <Entry name={andList(profile.skills.computer)} meta="Computer skills" />
        <Entry name={profile.skills.language.name} meta={profile.skills.language.level} />
      </Group>
    </Section>
  );
}

/** A small sketch for the papers that have one, matched on the title. */
const sketchOf = (title: string): MiniChartKind | null =>
  /interest rates/i.test(title) ? 'regression' : /hedge fund/i.test(title) ? 'lines' : null;

export function Exhibits({ waterfall }: { waterfall: SkylineFigures }) {
  const papers = projects.filter(p => p.documentPath?.endsWith('.pdf'));
  return (
    <Section id="exhibits" title="Exhibits" lead="Two models I built. Each figure is computed by the model it comes from.">
      <StackPlate />
      <WaterfallPlate f={waterfall} />
      <h3 className={s.subhead}>Also on file</h3>
      <ul className={s.alsoList}>
        {papers.map(p => {
          const sketch = sketchOf(p.title);
          return (
          <li key={p.title} className={sketch ? s.alsoChart : undefined}>
            {sketch && <MiniChart kind={sketch} />}
            <div>
              <a className={s.link} href={p.documentPath}>{p.title}</a>
              <div className={s.alsoMeta}>{p.description}</div>
            </div>
            <div className={s.alsoMeta}>{p.course}, {p.date}</div>
          </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function Record() {
  // The deal as underwritten, from the capital stack engine, so it always matches Exhibit A.
  const state = defaultState();
  const { ctx } = computeAll(state);
  return (
    <Section id="record" title="Track record" lead="Deals I have worked on, and where.">
      <div className={s.dealCols} aria-hidden><span>Deal</span><span>My part</span></div>
      <ul className={s.deals}>
        <li className={s.deal}>
          <div>
            <h3 className={s.dealName}>7800 Burleson Rd</h3>
            <p className={s.dealSize}>
              East Austin development, {state.project.name.toLowerCase()}. {money(ctx.tdc)} total development cost.
            </p>
            <p className={s.dealWhere}>Bercy Chen Studio, 2026</p>
          </div>
          <p className={s.dealPart}>
            Built the monthly cash flow model with the CHDO tax abatement, and compared the two financing structures in
            Exhibit A on blended cost of capital, DSCR and LP returns. Sat in on JPMorgan’s credit review: submarket
            vacancy, new supply risk and concession-adjusted rents.
          </p>
        </li>
        {deals.map(d => (
          <li key={d.name} className={s.deal}>
            <div>
              <h3 className={s.dealName}>{d.name}</h3>
              {d.size && <p className={s.dealSize}>{d.size}</p>}
              <p className={s.dealWhere}>{d.where}</p>
            </div>
            <p className={s.dealPart}>
              {d.part}
              {d.doc && <span className={s.dealDoc}><a className={s.link} href={d.doc.href}>{d.doc.label}</a></span>}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function NextStep() {
  const tel = `+1${contact.phone.replace(/\D/g, '')}`;
  const linkedin = contact.linkedin.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  return (
    <Section id="contact" title="Next step">
      <p className={s.contactLead}>
        I am available for internships, full-time roles and informational interviews in real estate development, finance
        and investment. Email is the fastest way to reach me.
      </p>
      <dl className={s.contact}>
        <div><dt>Email</dt><dd><a className={s.link} href={`mailto:${contact.email}`}>{contact.email}</a></dd></div>
        <div><dt>Phone</dt><dd><a className={s.link} href={`tel:${tel}`}>{contact.phone}</a></dd></div>
        <div><dt>Call</dt><dd><a className={s.link} href={CALENDLY} target="_blank" rel="noopener noreferrer">Book a 30 minute call</a></dd></div>
        <div><dt>LinkedIn</dt><dd><a className={s.link} href={contact.linkedin} target="_blank" rel="noopener noreferrer">{linkedin}</a></dd></div>
        <div><dt>Résumé</dt><dd><a className={s.link} href={CV_PATH}>Download the résumé (PDF)</a></dd></div>
        <div><dt>Location</dt><dd>{contact.location}. {profile.workEligibility}.</dd></div>
      </dl>
    </Section>
  );
}

export function Colophon() {
  return (
    <footer className={s.foot}>
      <div className={`${s.wrap} ${s.footIn}`}>
        <span>© {new Date().getFullYear()} {profile.name}</span>
      </div>
    </footer>
  );
}
