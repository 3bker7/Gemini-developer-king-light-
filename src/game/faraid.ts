// ── Chain Step 3 (B29): the exact faraid engine ─────────────────────
//
// علم الفرائض implemented as exact rational arithmetic — no floats,
// no invented weights. This module is PURE: it takes an abstract
// kinship description (citizen ids grouped by relation) and returns
// each heir's exact fraction of the distributable pool, plus the
// fraction reverting to Bayt al-Mal (the Palace of the People).
//
// Rules implemented (majority / Zayd ibn Thabit positions, the
// tradition Egypt's personal-status practice follows):
//   - Fixed shares (فروض): spouse 1/2|1/4 and 1/4|1/8, mother 1/3|1/6,
//     father 1/6, daughters 1/2|2/3, son's daughters (incl. the 1/6
//     completion), grandmothers 1/6, full/paternal sisters (incl. the
//     1/6 completion), maternal siblings 1/6|1/3 per capita.
//   - العمريتان: with spouse + father + mother and no descendants,
//     the mother takes 1/3 OF THE REMAINDER after the spouse's share.
//   - Full hajb table: son blocks son's children & all sibling lines;
//     father blocks grandfather, paternal grandmothers and all
//     sibling lines; descendants block maternal siblings; nearer
//     grandmother blocks her own farther line, side by side.
//   - 'Asaba in strict order: sons (with daughters 2:1) -> son's sons
//     -> father -> grandfather -> full brothers (with sisters) ->
//     full nephews -> paternal brothers -> paternal nephews ->
//     sisters WITH daughters (عصبة مع الغير) -> uncles -> their sons.
//   - Grandfather with siblings (no descendants, no father): Zayd's
//     rule — he takes the best of 1/6 of the estate, 1/3 of the
//     residue, muqasama (sharing as a brother), or the sisters'
//     faraid route when only sisters stand with him.
//   - المشتركة: husband + mother + >=2 maternal siblings + full
//     brother(s): the maternal third is shared PER CAPITA among the
//     maternal siblings and the full siblings together.
//   - الأكدرية as its canonical special case (denominator 27).
//   - Awl (عول): faraid exceeding the pool are scaled down pro-rata.
//   - Radd (رد): an excess with no 'asaba returns to the faraid
//     heirs EXCEPT the spouse; a spouse alone keeps only his/her
//     fixed share and the rest reverts to Bayt al-Mal.
//   - No dhawu al-arham: kin beyond the engine's classes do not
//     inherit; their would-be share reverts to Bayt al-Mal.
//
// Documented simplifications (game derivation limits, not fiqh
// choices): kinship is derived from recorded parentIds only, so a
// sibling sharing exactly one RECORDED parent is classified by that
// parent; in grandfather muqasama the sibling pool is the senior
// line present (full, else paternal) — the mu'addah counting of the
// junior line against him is not modelled; with a grandfather and
// female descendants, sisters share the residue WITH him by
// muqasama units instead of a separate مع الغير slot.

export interface Frac {
  n: number;
  d: number;
}

function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b !== 0) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a === 0 ? 1 : a;
}

export function frac(n: number, d: number = 1): Frac {
  if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) return { n: 0, d: 1 };
  let nn = Math.trunc(n);
  let dd = Math.trunc(d);
  if (dd < 0) {
    dd = -dd;
    nn = -nn;
  }
  if (nn === 0) return { n: 0, d: 1 };
  const g = gcd(nn, dd);
  return { n: nn / g, d: dd / g };
}

export const FRAC_ZERO: Frac = { n: 0, d: 1 };
export const FRAC_ONE: Frac = { n: 1, d: 1 };

export function fAdd(a: Frac, b: Frac): Frac {
  return frac(a.n * b.d + b.n * a.d, a.d * b.d);
}
export function fSub(a: Frac, b: Frac): Frac {
  return frac(a.n * b.d - b.n * a.d, a.d * b.d);
}
export function fMul(a: Frac, b: Frac): Frac {
  return frac(a.n * b.n, a.d * b.d);
}
export function fDiv(a: Frac, b: Frac): Frac {
  if (b.n === 0) return { n: 0, d: 1 };
  return frac(a.n * b.d, a.d * b.n);
}
export function fCmp(a: Frac, b: Frac): number {
  const lhs = a.n * b.d;
  const rhs = b.n * a.d;
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}
export function fIsPositive(a: Frac): boolean {
  return a.n > 0;
}

export type GrandmotherLine = 'maternal' | 'paternal' | 'grandPaternal';

export interface FaraidGrandmother {
  id: number;
  line: GrandmotherLine;
}

export interface FaraidKinship {
  husbandId: number | null;
  wifeIds: number[];
  sonIds: number[];
  daughterIds: number[];
  sonSonIds: number[];
  sonDaughterIds: number[];
  fatherId: number | null;
  motherId: number | null;
  /** Nearest living paternal grandfather (father's father line). */
  grandfatherId: number | null;
  grandmothers: FaraidGrandmother[];
  fullBrotherIds: number[];
  fullSisterIds: number[];
  paternalBrotherIds: number[];
  paternalSisterIds: number[];
  maternalBrotherIds: number[];
  maternalSisterIds: number[];
  fullNephewIds: number[];
  paternalNephewIds: number[];
  fullUncleIds: number[];
  paternalUncleIds: number[];
  fullUncleSonIds: number[];
  paternalUncleSonIds: number[];
}

export interface FaraidShare {
  id: number;
  num: number;
  den: number;
  relationAr: string;
}

export interface FaraidResult {
  /** Exact fractions of the distributable pool; sum + baytAlMal = 1. */
  shares: FaraidShare[];
  baytAlMal: Frac;
  awlApplied: boolean;
  raddApplied: boolean;
}

interface ClassSlot {
  key: string;
  relationAr: string;
  ids: number[];
  /** Per-capita split when true; 2:1 male:female units otherwise. */
  perCapita: boolean;
  maleIds?: number[];
}

const REL = {
  husband: 'الزوج',
  wife: 'الزوجة',
  father: 'الأب',
  mother: 'الأم',
  grandfather: 'الجد',
  grandmother: 'الجدة',
  son: 'الابن',
  daughter: 'الابنة',
  sonSon: 'ابن الابن',
  sonDaughter: 'ابنة الابن',
  fullBrother: 'الأخ الشقيق',
  fullSister: 'الأخت الشقيقة',
  paternalBrother: 'الأخ لأب',
  paternalSister: 'الأخت لأب',
  maternalBrother: 'الأخ لأم',
  maternalSister: 'الأخت لأم',
  fullNephew: 'ابن الأخ الشقيق',
  paternalNephew: 'ابن الأخ لأب',
  fullUncle: 'العم الشقيق',
  paternalUncle: 'العم لأب',
  fullUncleSon: 'ابن العم الشقيق',
  paternalUncleSon: 'ابن العم لأب',
} as const;

/**
 * Compute the exact faraid distribution for one deceased. Pure and
 * deterministic: the same kinship always yields the same fractions.
 */
export function computeFaraidShares(kin: FaraidKinship): FaraidResult {
  const hasSon = kin.sonIds.length > 0;
  const hasSonSon = kin.sonSonIds.length > 0;
  const hasMaleDesc = hasSon || hasSonSon;
  const hasDesc =
    hasMaleDesc || kin.daughterIds.length > 0 || kin.sonDaughterIds.length > 0;
  const fatherAlive = kin.fatherId !== null;
  const motherAlive = kin.motherId !== null;
  const gfAlive = !fatherAlive && kin.grandfatherId !== null;
  const siblingCount =
    kin.fullBrotherIds.length +
    kin.fullSisterIds.length +
    kin.paternalBrotherIds.length +
    kin.paternalSisterIds.length +
    kin.maternalBrotherIds.length +
    kin.maternalSisterIds.length;
  const spousePresent = kin.husbandId !== null || kin.wifeIds.length > 0;
  const spouseFrac = kin.husbandId !== null
    ? hasDesc
      ? frac(1, 4)
      : frac(1, 2)
    : kin.wifeIds.length > 0
      ? hasDesc
        ? frac(1, 8)
        : frac(1, 4)
      : FRAC_ZERO;

  // ── الأكدرية (canonical special case, denominator 27) ────────────
  // Husband + mother + grandfather + exactly ONE full sister, nothing
  // else standing. Base 6 awls to 9, then the sister's and the
  // grandfather's portions pool and split 2:1 in his favour:
  // husband 9/27, mother 6/27, grandfather 8/27, sister 4/27.
  if (
    kin.husbandId !== null &&
    kin.wifeIds.length === 0 &&
    motherAlive &&
    gfAlive &&
    !hasDesc &&
    kin.fullSisterIds.length === 1 &&
    kin.fullBrotherIds.length === 0 &&
    kin.paternalBrotherIds.length === 0 &&
    kin.paternalSisterIds.length === 0 &&
    kin.maternalBrotherIds.length === 0 &&
    kin.maternalSisterIds.length === 0 &&
    kin.grandmothers.length === 0 &&
    kin.fullNephewIds.length === 0 &&
    kin.paternalNephewIds.length === 0 &&
    kin.fullUncleIds.length === 0 &&
    kin.paternalUncleIds.length === 0 &&
    kin.fullUncleSonIds.length === 0 &&
    kin.paternalUncleSonIds.length === 0
  ) {
    return {
      shares: [
        { id: kin.husbandId, num: 9, den: 27, relationAr: REL.husband },
        { id: kin.motherId as number, num: 6, den: 27, relationAr: REL.mother },
        { id: kin.grandfatherId as number, num: 8, den: 27, relationAr: REL.grandfather },
        { id: kin.fullSisterIds[0], num: 4, den: 27, relationAr: REL.fullSister },
      ],
      baytAlMal: FRAC_ZERO,
      awlApplied: true,
      raddApplied: false,
    };
  }

  // ── Fixed shares (faraid classes) ────────────────────────────────
  // classKey -> { total fraction, split rule }
  interface FaraidClass {
    total: Frac;
    entries: { id: number; relationAr: string; units: number }[];
    isSpouse: boolean;
  }
  const classes = new Map<string, FaraidClass>();
  const addClass = (
    key: string,
    total: Frac,
    entries: { id: number; relationAr: string; units: number }[],
    isSpouse = false
  ) => {
    if (entries.length === 0 || !fIsPositive(total)) return;
    classes.set(key, { total, entries, isSpouse });
  };

  if (kin.husbandId !== null) {
    addClass('husband', spouseFrac, [{ id: kin.husbandId, relationAr: REL.husband, units: 1 }], true);
  }
  if (kin.wifeIds.length > 0) {
    addClass(
      'wives',
      spouseFrac,
      kin.wifeIds.map((id) => ({ id, relationAr: REL.wife, units: 1 })),
      true
    );
  }

  // Mother — with the العمريتان remainder rule.
  const isUmariyyah =
    spousePresent && fatherAlive && motherAlive && !hasDesc && siblingCount < 2;
  if (motherAlive) {
    const motherFrac = isUmariyyah
      ? fMul(fSub(FRAC_ONE, spouseFrac), frac(1, 3))
      : hasDesc || siblingCount >= 2
        ? frac(1, 6)
        : frac(1, 3);
    addClass('mother', motherFrac, [{ id: kin.motherId as number, relationAr: REL.mother, units: 1 }]);
  }

  // Father's fixed share (his residuary role is resolved later).
  if (fatherAlive && hasDesc) {
    addClass('father', frac(1, 6), [{ id: kin.fatherId as number, relationAr: REL.father, units: 1 }]);
  }

  // Daughters (only when no son — with a son they join his 'asaba).
  if (!hasSon && kin.daughterIds.length > 0) {
    addClass(
      'daughters',
      kin.daughterIds.length === 1 ? frac(1, 2) : frac(2, 3),
      kin.daughterIds.map((id) => ({ id, relationAr: REL.daughter, units: 1 }))
    );
  }

  // Son's daughters: blocked by a son. With a son's son they join his
  // 'asaba group instead. With exactly one daughter they complete the
  // two-thirds (1/6); with 2+ daughters and no son's son they fall.
  if (!hasSon && !hasSonSon && kin.sonDaughterIds.length > 0) {
    if (kin.daughterIds.length === 0) {
      addClass(
        'sonDaughters',
        kin.sonDaughterIds.length === 1 ? frac(1, 2) : frac(2, 3),
        kin.sonDaughterIds.map((id) => ({ id, relationAr: REL.sonDaughter, units: 1 }))
      );
    } else if (kin.daughterIds.length === 1) {
      addClass(
        'sonDaughters',
        frac(1, 6),
        kin.sonDaughterIds.map((id) => ({ id, relationAr: REL.sonDaughter, units: 1 }))
      );
    }
  }

  // Grandmothers: 1/6 shared, blocked line by line — the mother
  // blocks the maternal line, the father blocks the paternal lines,
  // the grandfather blocks his own mother's line.
  const liveGrandmothers = kin.grandmothers.filter((g) => {
    if (g.line === 'maternal') return !motherAlive;
    if (g.line === 'paternal') return !fatherAlive;
    return !fatherAlive && !gfAlive;
  });
  if (liveGrandmothers.length > 0) {
    addClass(
      'grandmothers',
      frac(1, 6),
      liveGrandmothers.map((g) => ({ id: g.id, relationAr: REL.grandmother, units: 1 }))
    );
  }

  // Maternal siblings: blocked by any descendant, the father, or the
  // grandfather. Per capita — male and female equal here.
  const maternalBlocked = hasDesc || fatherAlive || gfAlive;
  const maternalIds = [...kin.maternalBrotherIds, ...kin.maternalSisterIds];
  const isMushtaraka =
    !maternalBlocked &&
    maternalIds.length >= 2 &&
    kin.fullBrotherIds.length >= 1 &&
    kin.husbandId !== null &&
    motherAlive &&
    !fatherAlive &&
    !gfAlive;
  if (!maternalBlocked && maternalIds.length > 0) {
    if (isMushtaraka) {
      // المشتركة: the third is shared per capita among the maternal
      // siblings AND the full siblings together.
      addClass('mushtaraka', frac(1, 3), [
        ...kin.maternalBrotherIds.map((id) => ({ id, relationAr: REL.maternalBrother, units: 1 })),
        ...kin.maternalSisterIds.map((id) => ({ id, relationAr: REL.maternalSister, units: 1 })),
        ...kin.fullBrotherIds.map((id) => ({ id, relationAr: REL.fullBrother, units: 1 })),
        ...kin.fullSisterIds.map((id) => ({ id, relationAr: REL.fullSister, units: 1 })),
      ]);
    } else {
      addClass(
        'maternalSiblings',
        maternalIds.length === 1 ? frac(1, 6) : frac(1, 3),
        [
          ...kin.maternalBrotherIds.map((id) => ({ id, relationAr: REL.maternalBrother, units: 1 })),
          ...kin.maternalSisterIds.map((id) => ({ id, relationAr: REL.maternalSister, units: 1 })),
        ]
      );
    }
  }

  // ── Sisters' faraid & the grandfather module ─────────────────────
  // Sisters hold a fixed share only when: no male descendant, no
  // father, no brother of their line, no female descendants (else
  // they are عصبة مع الغير), and no grandfather (he takes them into
  // muqasama instead).
  const sistersFaraidPossible =
    !hasMaleDesc && !fatherAlive && !hasDesc;
  if (sistersFaraidPossible && !gfAlive) {
    if (kin.fullBrotherIds.length === 0 && kin.fullSisterIds.length > 0) {
      addClass(
        'fullSisters',
        kin.fullSisterIds.length === 1 ? frac(1, 2) : frac(2, 3),
        kin.fullSisterIds.map((id) => ({ id, relationAr: REL.fullSister, units: 1 }))
      );
      // Paternal sisters complete the two-thirds behind ONE full
      // sister (1/6), when they have no brother of their own line.
      if (
        kin.fullSisterIds.length === 1 &&
        kin.paternalBrotherIds.length === 0 &&
        kin.paternalSisterIds.length > 0
      ) {
        addClass(
          'paternalSisters',
          frac(1, 6),
          kin.paternalSisterIds.map((id) => ({ id, relationAr: REL.paternalSister, units: 1 }))
        );
      }
    } else if (
      kin.fullSisterIds.length === 0 &&
      kin.paternalBrotherIds.length === 0 &&
      kin.paternalSisterIds.length > 0
    ) {
      addClass(
        'paternalSisters',
        kin.paternalSisterIds.length === 1 ? frac(1, 2) : frac(2, 3),
        kin.paternalSisterIds.map((id) => ({ id, relationAr: REL.paternalSister, units: 1 }))
      );
    }
  }

  // Direct (non-class) assignments — grandfather muqasama outcomes.
  const direct = new Map<number, { frac: Frac; relationAr: string }>();
  const addDirect = (id: number, f: Frac, relationAr: string) => {
    if (!fIsPositive(f)) return;
    const prev = direct.get(id);
    direct.set(id, { frac: prev ? fAdd(prev.frac, f) : f, relationAr });
  };

  // Residuary candidates, in strict order. Each takes the WHOLE
  // residue; later slots get nothing.
  interface ResiduarySlot {
    key: string;
    entries: { id: number; relationAr: string; units: number }[];
  }
  const residuary: ResiduarySlot[] = [];
  if (hasSon) {
    residuary.push({
      key: 'sons',
      entries: [
        ...kin.sonIds.map((id) => ({ id, relationAr: REL.son, units: 2 })),
        ...kin.daughterIds.map((id) => ({ id, relationAr: REL.daughter, units: 1 })),
      ],
    });
  } else if (hasSonSon) {
    residuary.push({
      key: 'sonSons',
      entries: [
        ...kin.sonSonIds.map((id) => ({ id, relationAr: REL.sonSon, units: 2 })),
        ...kin.sonDaughterIds.map((id) => ({ id, relationAr: REL.sonDaughter, units: 1 })),
      ],
    });
  }
  if (fatherAlive) {
    residuary.push({
      key: 'father',
      entries: [{ id: kin.fatherId as number, relationAr: REL.father, units: 1 }],
    });
  }

  // Grandfather module.
  let gfHandled = false;
  if (gfAlive) {
    const gfId = kin.grandfatherId as number;
    if (hasMaleDesc) {
      addClass('grandfather', frac(1, 6), [{ id: gfId, relationAr: REL.grandfather, units: 1 }]);
      gfHandled = true;
    } else if (hasDesc) {
      // Female descendants only: 1/6 + the residue as 'asaba. Sisters
      // standing with him share that residue by muqasama units
      // (documented engine rule, see header).
      addClass('grandfather', frac(1, 6), [{ id: gfId, relationAr: REL.grandfather, units: 1 }]);
      const sisterLine =
        kin.fullSisterIds.length > 0
          ? kin.fullSisterIds.map((id) => ({ id, relationAr: REL.fullSister, units: 1 }))
          : kin.paternalSisterIds.map((id) => ({ id, relationAr: REL.paternalSister, units: 1 }));
      const brothersLine =
        kin.fullBrotherIds.length > 0
          ? kin.fullBrotherIds.map((id) => ({ id, relationAr: REL.fullBrother, units: 2 }))
          : kin.paternalBrotherIds.map((id) => ({ id, relationAr: REL.paternalBrother, units: 2 }));
      residuary.push({
        key: 'grandfather',
        entries: [
          { id: gfId, relationAr: REL.grandfather, units: 2 },
          ...brothersLine,
          ...sisterLine,
        ],
      });
      gfHandled = true;
    } else {
      const hasSiblings =
        kin.fullBrotherIds.length +
          kin.fullSisterIds.length +
          kin.paternalBrotherIds.length +
          kin.paternalSisterIds.length >
        0;
      if (!hasSiblings) {
        residuary.push({
          key: 'grandfather',
          entries: [{ id: gfId, relationAr: REL.grandfather, units: 1 }],
        });
        gfHandled = true;
      } else {
        // Muqasama: grandfather against the senior sibling line.
        const othersTotal = [...classes.values()].reduce(
          (acc, c) => fAdd(acc, c.total),
          FRAC_ZERO
        );
        if (fCmp(othersTotal, FRAC_ONE) >= 0) {
          // No residue exists to share; he takes his 1/6 and the
          // estate awls across every fixed share.
          addClass('grandfather', frac(1, 6), [{ id: gfId, relationAr: REL.grandfather, units: 1 }]);
          gfHandled = true;
        } else {
          const residue = fSub(FRAC_ONE, othersTotal);
          const useFullLine =
            kin.fullBrotherIds.length + kin.fullSisterIds.length > 0;
          const sibBrothers = useFullLine ? kin.fullBrotherIds : kin.paternalBrotherIds;
          const sibSisters = useFullLine ? kin.fullSisterIds : kin.paternalSisterIds;
          const sibEntries = [
            ...sibBrothers.map((id) => ({
              id,
              relationAr: useFullLine ? REL.fullBrother : REL.paternalBrother,
              units: 2,
            })),
            ...sibSisters.map((id) => ({
              id,
              relationAr: useFullLine ? REL.fullSister : REL.paternalSister,
              units: 1,
            })),
          ];
          const sibUnits = sibEntries.reduce((s, e) => s + e.units, 0);
          // Option A: 1/6 of the whole estate. Option B: 1/3 of the
          // residue. Option C: muqasama over the residue.
          const optA = frac(1, 6);
          const optB = fMul(residue, frac(1, 3));
          const optC = fMul(residue, frac(2, sibUnits + 2));
          let gfShare = optA;
          if (fCmp(optB, gfShare) > 0) gfShare = optB;
          if (fCmp(optC, gfShare) > 0) gfShare = optC;
          // Option D (sisters only): the sisters take their faraid
          // and the grandfather the residue, floored at 1/6 (awl
          // applies past that). Compare his true outcome under awl.
          let sistersRoute: Frac | null = null;
          if (sibBrothers.length === 0 && sibSisters.length > 0) {
            const sistersFrac = sibSisters.length === 1 ? frac(1, 2) : frac(2, 3);
            const denom = fAdd(fAdd(othersTotal, sistersFrac), frac(1, 6));
            const gfOutcome = fCmp(denom, FRAC_ONE) > 0
              ? fDiv(frac(1, 6), denom)
              : fSub(fSub(FRAC_ONE, othersTotal), sistersFrac);
            if (fCmp(gfOutcome, gfShare) > 0) {
              sistersRoute = sistersFrac;
            }
          }
          if (sistersRoute) {
            addClass(
              useFullLine ? 'fullSisters' : 'paternalSisters',
              sistersRoute,
              sibSisters.map((id) => ({
                id,
                relationAr: useFullLine ? REL.fullSister : REL.paternalSister,
                units: 1,
              }))
            );
            addClass('grandfather', frac(1, 6), [
              { id: gfId, relationAr: REL.grandfather, units: 1 },
            ]);
            residuary.push({
              key: 'grandfather',
              entries: [{ id: gfId, relationAr: REL.grandfather, units: 1 }],
            });
          } else {
            addDirect(gfId, gfShare, REL.grandfather);
            const sibResidue = fSub(residue, gfShare);
            if (fIsPositive(sibResidue) && sibUnits > 0) {
              for (const e of sibEntries) {
                addDirect(e.id, fMul(sibResidue, frac(e.units, sibUnits)), e.relationAr);
              }
            }
          }
          gfHandled = true;
        }
      }
    }
  }

  // Remaining residuary slots (skipped for anyone the grandfather
  // module already settled).
  const settledByGf = gfHandled && gfAlive;
  if (!settledByGf || !hasDesc) {
    // Brothers' groups stand behind the grandfather entirely: when
    // the module ran, siblings were consumed by it.
  }
  if (!settledByGf) {
    if (kin.fullBrotherIds.length > 0) {
      residuary.push({
        key: 'fullBrothers',
        entries: [
          ...kin.fullBrotherIds.map((id) => ({ id, relationAr: REL.fullBrother, units: 2 })),
          ...kin.fullSisterIds.map((id) => ({ id, relationAr: REL.fullSister, units: 1 })),
        ],
      });
    }
    if (kin.paternalBrotherIds.length > 0) {
      residuary.push({
        key: 'paternalBrothers',
        entries: [
          ...kin.paternalBrotherIds.map((id) => ({ id, relationAr: REL.paternalBrother, units: 2 })),
          ...kin.paternalSisterIds.map((id) => ({ id, relationAr: REL.paternalSister, units: 1 })),
        ],
      });
    }
    if (kin.fullNephewIds.length > 0) {
      residuary.push({
        key: 'fullNephews',
        entries: kin.fullNephewIds.map((id) => ({ id, relationAr: REL.fullNephew, units: 2 })),
      });
    }
    if (kin.paternalNephewIds.length > 0) {
      residuary.push({
        key: 'paternalNephews',
        entries: kin.paternalNephewIds.map((id) => ({ id, relationAr: REL.paternalNephew, units: 2 })),
      });
    }
    // Sisters WITH female descendants (عصبة مع الغير), full line
    // first. Only when they hold no faraid and no brother stands.
    if (hasDesc && !hasMaleDesc && kin.fullBrotherIds.length === 0 && kin.fullSisterIds.length > 0) {
      residuary.push({
        key: 'fullSistersWithDaughters',
        entries: kin.fullSisterIds.map((id) => ({ id, relationAr: REL.fullSister, units: 1 })),
      });
    }
    if (
      hasDesc &&
      !hasMaleDesc &&
      kin.fullBrotherIds.length === 0 &&
      kin.fullSisterIds.length === 0 &&
      kin.paternalBrotherIds.length === 0 &&
      kin.paternalSisterIds.length > 0
    ) {
      residuary.push({
        key: 'paternalSistersWithDaughters',
        entries: kin.paternalSisterIds.map((id) => ({ id, relationAr: REL.paternalSister, units: 1 })),
      });
    }
    if (kin.fullUncleIds.length > 0) {
      residuary.push({
        key: 'fullUncles',
        entries: kin.fullUncleIds.map((id) => ({ id, relationAr: REL.fullUncle, units: 2 })),
      });
    }
    if (kin.paternalUncleIds.length > 0) {
      residuary.push({
        key: 'paternalUncles',
        entries: kin.paternalUncleIds.map((id) => ({ id, relationAr: REL.paternalUncle, units: 2 })),
      });
    }
    if (kin.fullUncleSonIds.length > 0) {
      residuary.push({
        key: 'fullUncleSons',
        entries: kin.fullUncleSonIds.map((id) => ({ id, relationAr: REL.fullUncleSon, units: 2 })),
      });
    }
    if (kin.paternalUncleSonIds.length > 0) {
      residuary.push({
        key: 'paternalUncleSons',
        entries: kin.paternalUncleSonIds.map((id) => ({ id, relationAr: REL.paternalUncleSon, units: 2 })),
      });
    }
  }

  // ── Resolution: awl / residue / radd ─────────────────────────────
  const classTotal = [...classes.values()].reduce((acc, c) => fAdd(acc, c.total), FRAC_ZERO);
  const directTotal = [...direct.values()].reduce((acc, d) => fAdd(acc, d.frac), FRAC_ZERO);
  const fixedTotal = fAdd(classTotal, directTotal);

  const perId = new Map<number, { frac: Frac; relationAr: string }>();
  const credit = (id: number, f: Frac, relationAr: string) => {
    if (!fIsPositive(f)) return;
    const prev = perId.get(id);
    perId.set(id, { frac: prev ? fAdd(prev.frac, f) : f, relationAr });
  };
  const creditClass = (c: FaraidClass, scale: Frac) => {
    const units = c.entries.reduce((s, e) => s + e.units, 0);
    if (units <= 0) return;
    for (const e of c.entries) {
      credit(e.id, fMul(fMul(c.total, scale), frac(e.units, units)), e.relationAr);
    }
  };

  let awlApplied = false;
  let raddApplied = false;
  let baytAlMal = FRAC_ZERO;

  if (fCmp(fixedTotal, FRAC_ONE) > 0) {
    // Awl: every fixed share scales down pro-rata; 'asaba gets 0.
    awlApplied = true;
    const scale = fDiv(FRAC_ONE, fixedTotal);
    for (const c of classes.values()) creditClass(c, scale);
    for (const [id, d] of direct) credit(id, fMul(d.frac, scale), d.relationAr);
  } else {
    for (const c of classes.values()) creditClass(c, FRAC_ONE);
    for (const [id, d] of direct) credit(id, d.frac, d.relationAr);
    const residue = fSub(FRAC_ONE, fixedTotal);
    if (fIsPositive(residue)) {
      const slot = residuary.find((s) => s.entries.length > 0);
      if (slot) {
        const units = slot.entries.reduce((s, e) => s + e.units, 0);
        for (const e of slot.entries) {
          credit(e.id, fMul(residue, frac(e.units, units)), e.relationAr);
        }
      } else {
        // Radd: return the excess to the faraid heirs, spouse
        // excluded. Direct (muqasama) holders are 'asaba in nature
        // and never coexist with a residue, so only classes count.
        const raddBase = [...classes.values()]
          .filter((c) => !c.isSpouse)
          .reduce((acc, c) => fAdd(acc, c.total), FRAC_ZERO);
        if (fIsPositive(raddBase)) {
          raddApplied = true;
          // Recompute: non-spouse classes scale so classes+direct = 1.
          perId.clear();
          const target = fSub(FRAC_ONE, directTotal);
          const nonSpouseTotal = raddBase;
          const spouseTotal = [...classes.values()]
            .filter((c) => c.isSpouse)
            .reduce((acc, c) => fAdd(acc, c.total), FRAC_ZERO);
          const scale = fDiv(fSub(target, spouseTotal), nonSpouseTotal);
          for (const c of classes.values()) {
            creditClass(c, c.isSpouse ? FRAC_ONE : scale);
          }
          for (const [id, d] of direct) credit(id, d.frac, d.relationAr);
        } else {
          baytAlMal = residue;
        }
      }
    }
  }

  const shares: FaraidShare[] = [...perId.entries()]
    .map(([id, v]) => ({ id, num: v.frac.n, den: v.frac.d, relationAr: v.relationAr }))
    .filter((s) => s.num > 0);
  // Deterministic order: fraction descending, then id ascending.
  shares.sort((a, b) => {
    const c = fCmp({ n: b.num, d: b.den }, { n: a.num, d: a.den });
    return c !== 0 ? c : a.id - b.id;
  });
  return { shares, baytAlMal, awlApplied, raddApplied };
}

/**
 * Convert exact fractions of a silver pool into integer silver by
 * the LARGEST REMAINDER method: every share is floored, then the
 * leftover units go one each to the largest fractional parts (ties
 * broken by larger fraction, then lower id). The result sums EXACTLY
 * to the pool — conservation to the last silver, deterministically.
 */
export function silverByLargestRemainder(
  poolSilver: number,
  shares: { id: number; num: number; den: number }[],
  baytFrac: Frac
): { perId: Map<number, number>; baytSilver: number } {
  const pool = Math.max(0, Math.trunc(poolSilver));
  interface Row {
    id: number; // -1 = bayt al-mal
    floor: number;
    remNum: number; // fractional remainder as remNum/den
    den: number;
    frac: Frac;
  }
  const rows: Row[] = [];
  const push = (id: number, f: Frac) => {
    const exact = f.n * pool;
    const fl = Math.floor(exact / f.d);
    rows.push({ id, floor: fl, remNum: exact - fl * f.d, den: f.d, frac: f });
  };
  for (const s of shares) push(s.id, frac(s.num, s.den));
  if (fIsPositive(baytFrac)) push(-1, baytFrac);
  let assigned = rows.reduce((s, r) => s + r.floor, 0);
  let leftover = pool - assigned;
  const order = [...rows].sort((a, b) => {
    // Larger fractional remainder first (compare remNum/den).
    const lhs = a.remNum * b.den;
    const rhs = b.remNum * a.den;
    if (lhs !== rhs) return rhs - lhs;
    const fc = fCmp(b.frac, a.frac);
    if (fc !== 0) return fc;
    return a.id - b.id;
  });
  const perId = new Map<number, number>();
  let baytSilver = 0;
  for (const r of rows) {
    if (r.id === -1) baytSilver = r.floor;
    else perId.set(r.id, r.floor);
  }
  let i = 0;
  while (leftover > 0 && order.length > 0) {
    const r = order[i % order.length];
    if (r.id === -1) baytSilver += 1;
    else perId.set(r.id, (perId.get(r.id) ?? 0) + 1);
    leftover -= 1;
    i += 1;
  }
  return { perId, baytSilver };
}
