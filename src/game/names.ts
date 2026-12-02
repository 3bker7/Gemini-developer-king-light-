export const MALE_NAMES = [
  'أحمد',
  'سالم',
  'يوسف',
  'طارق',
  'كريم',
  'ناصر',
  'خالد',
  'عمر',
  'زيد',
  'بدر',
  'سعيد',
  'حسن',
  'ماجد',
  'رامي',
  'نبيل',
  'وليد',
  'فارس',
  'رشيد',
  'سامي',
  'منصور',
  'جاسم',
  'عدنان',
  'هشام',
  'محمود',
] as const;

export const FEMALE_NAMES = [
  'ليلى',
  'سلمى',
  'نور',
  'مريم',
  'هند',
  'دلال',
  'آمنة',
  'زينب',
  'ريم',
  'سارة',
  'فاطمة',
  'ياسمين',
  'رقية',
  'ندى',
  'حليمة',
  'سميرة',
] as const;

export function pickCitizenName(gender: 'm' | 'f', seed: number): string {
  const list = gender === 'f' ? FEMALE_NAMES : MALE_NAMES;
  const idx = Math.abs(Math.floor(seed)) % list.length;
  return list[idx];
}

// ── Mega-audit Tier 2 (S1): family names (surnames) ─────────────────────
// The audit measured 178 of 181 citizens sharing their FULL name with
// someone else, because the pool was 40 first names and nothing else.
// A citizen's full name is now «first + family»: the family name is a
// household property (founders and arrival households draw one, children
// inherit their father's), which widens the name space combinatorially
// (24×54 male, 16×54 female) while keeping families visibly related.
export const FAMILY_NAMES = [
  'النجار',
  'الحداد',
  'الصائغ',
  'الخباز',
  'العطار',
  'القاضي',
  'الفقيه',
  'الخطيب',
  'الراعي',
  'الصياد',
  'الفلاح',
  'التاجر',
  'البنّاء',
  'النقاش',
  'الخياط',
  'الحلاق',
  'الطحان',
  'الدباغ',
  'الحائك',
  'القصاب',
  'الحلواني',
  'الوراق',
  'الصيرفي',
  'البزاز',
  'السراج',
  'الحطاب',
  'الغواص',
  'الملاح',
  'البستاني',
  'الحلبي',
  'الشامي',
  'المصري',
  'الحجازي',
  'اليمني',
  'البغدادي',
  'القرطبي',
  'الدمشقي',
  'القاهري',
  'المغربي',
  'التونسي',
  'النجدي',
  'العماني',
  'الكوفي',
  'البصري',
  'المقدسي',
  'الطرابلسي',
  'الحموي',
  'الموصلي',
  'الأندلسي',
  'القيرواني',
  'الريفي',
  'السيناوي',
  'النوبي',
  'الحضرمي',
] as const;

export function pickFamilyName(seed: number): string {
  const idx = Math.abs(Math.floor(seed)) % FAMILY_NAMES.length;
  return FAMILY_NAMES[idx];
}

/** True when a full name already carries a family name (has a space). */
export function hasFamilyName(fullName: string): boolean {
  return fullName.trim().includes(' ');
}

/** The family name = last token of the full name ('' when none). */
export function familyNameOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

/** The given name = everything before the family name. */
export function givenNameOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(0, -1).join(' ') : fullName.trim();
}

/** Compose a full name from a given name and a family name. */
export function fullName(givenName: string, familyName: string): string {
  return familyName ? `${givenName} ${familyName}` : givenName;
}
