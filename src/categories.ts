/** Hebrew bank and card categories -> the English names used everywhere in the app. The Hebrew screens translate them back. */
export const CATEGORY_MAP: Record<string, string> = {
  "מזון ומשקאות": "Food & Drink",
  "מזון וצריכה": "Groceries",
  "מזון מהיר": "Fast Food",
  "מסעדות": "Restaurants",
  "מוסדות": "Institutions",
  "עמותות ותרומות": "Charity",
  "ביטוח": "Insurance",
  "ריהוט ובית": "Home & Furniture",
  "עיצוב הבית": "Home Decor",
  "אופנה": "Clothing",
  "שירותי תקשורת": "Telecom",
  "תקשורת ומחשבים": "Telecom & Computers",
  "חשמל ומחשבים": "Electronics",
  "דלק, חשמל וגז": "Fuel & Utilities",
  "תחבורה ורכבים": "Transport",
  "רפואה ובריאות": "Health",
  "רפואה ובתי מרקחת": "Pharmacy",
  "חינוך": "Education",
  "עירייה וממשלה": "Municipality & Gov",
  "ילדים": "Kids",
  "פנאי בילוי": "Leisure",
  "פנאי, בידור וספורט": "Leisure & Sport",
  "ספרים ודפוס": "Books & Print",
  "ציוד ומשרד": "Office Supplies",
  "משחקי מזל": "Lottery",
  "העברת כספים": "Transfers",
  "שונות": "Misc",
  "אנרגיה": "Energy",
  "בתי כלבו": "Department Stores",
  "טיפוח ויופי": "Personal Care",
  "מחשבים": "Computers",
  "מסעדות, קפה וברים": "Restaurants & Cafes",
  "רכב ותחבורה": "Car & Transport",
  "תיירות": "Travel",
  uncategorized: "Uncategorized",
};

export const normaliseCategory = (raw?: string | null): string =>
  (raw && CATEGORY_MAP[raw.trim()]) || (raw?.trim() || "Uncategorized");

const letter = /[\p{L}\p{N}]/u;
/** Does a rule's text appear in a description? Whole-word rules must not touch another letter or digit on either side. */
export function ruleMatches(description: string, pattern: string, wholeWord: boolean): boolean {
  const d = (description || "").toLowerCase(), p = (pattern || "").trim().toLowerCase();
  if (!p) return false;
  for (let i = d.indexOf(p); i >= 0; i = d.indexOf(p, i + 1)) {
    if (!wholeWord) return true;
    const before = i ? d[i - 1] : "", after = d[i + p.length] ?? "";
    if (!letter.test(before) && !letter.test(after)) return true;
  }
  return false;
}
