// The track record, deal by deal, from the experience and project entries. 7800 Burleson, the 316-unit development, is
// not listed here: its size and structures are read from the capital stack engine, so the record always matches Exhibit A.

export interface DealRow {
  name: string;
  where: string;
  /** Size, where it was part of the work. Shown under the name; left out when it is not known. */
  size?: string;
  part: string;
  /** The work itself, when it can be opened. */
  doc?: { href: string; label: string };
}

export const deals: DealRow[] = [
  {
    name: 'ArtHub ATX',
    where: 'Bercy Chen Studio, 2026',
    part: 'Developed the refinancing pitch deck for lenders, combining rent research, comparables and investment highlights.',
  },
  {
    // Figures from the one page summary it links to.
    name: 'Desert View Residences',
    where: 'Project Destined, 2026',
    size: '28-unit multifamily, Phoenix, AZ. $6.50MM purchase price.',
    part: 'Underwrote a value-add plan in Excel: $445K of renovations and amenities over four years, then a sale in year 10 at a 5.00% exit cap. Projected a 13.17% levered IRR and a 3.21x multiple (10.56% and 2.44x unlevered).',
    doc: { href: '/documents/Desert-View-Residences.pdf', label: 'One page summary (PDF)' },
  },
  {
    name: '60,000 SF retail center',
    where: 'ICSC Retail Real Estate Bridge Program, Fall 2026',
    size: '$10.4MM at an 8% cap',
    part: 'Built the landlord pro forma net of TI and leasing commissions, found a $4MM value lift from NNN expense recoveries over gross leases, and stress tested cap rates and rents. Evaluated the site on trade area demographics, visibility and parking.',
  },
];
