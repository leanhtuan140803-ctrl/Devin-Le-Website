'use client';

import CountUp from '@/components/CountUp';
import { useInView } from '@/hooks/useInView';
import { education } from '@/data/education';

/**
 * Charcoal band under the hero. The skyline stands on its top edge and the
 * numbers count up once when the band scrolls into view.
 * Every figure comes from elsewhere on the site (Experience, Projects, Education).
 */
const stats = [
  { value: '73', prefix: '$', suffix: 'M', label: 'Multifamily development underwritten' },
  { value: '316', prefix: '', suffix: '', label: 'Units in that development' },
  { value: '64', prefix: '', suffix: '', label: 'Years of U.S. data in my growth regression' },
  { value: education.gpa, prefix: '', suffix: '', label: 'GPA at UT Austin' },
];

export default function StatsBand() {
  const { ref, inView } = useInView(0.3);

  return (
    <section ref={ref} className="bg-charcoal text-white" aria-label="Highlights">
      <div className="max-w-7xl mx-auto px-6 lg:px-8 py-12 lg:py-14">
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-10">
          {stats.map((stat, i) => (
            <div
              key={stat.label}
              className={`stat-item animate-on-scroll ${inView ? 'in-view' : ''}`}
              style={{ transitionDelay: `${i * 120}ms` }}
            >
              <dd className="font-serif font-bold text-4xl sm:text-5xl lg:text-6xl leading-none">
                <span className={i === 0 ? 'text-burnt-orange-light' : 'text-white'}>
                  <CountUp
                    value={stat.value}
                    prefix={stat.prefix}
                    suffix={stat.suffix}
                    start={inView}
                    durationMs={1600 + i * 150}
                  />
                </span>
              </dd>
              <div className="stat-rule" aria-hidden="true" />
              <dt className="text-white/70 text-xs sm:text-sm uppercase tracking-wider leading-snug max-w-[15rem]">
                {stat.label}
              </dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
