import { app } from './household';

/**
 * Hebrew for the main screens. English text is its own key, so a missing line simply shows in English:
 * to translate more, wrap the text in tr('…') and add it here. {x} is filled in from the second argument.
 */
const HE: Record<string, string> = {
  // menu
  'Out of Minus': 'יוצאים מהמינוס', Home: 'בית', 'Debt-free plan': 'התוכנית לחיסול החובות', 'Family view': 'התמונה המשפחתית', 'Simple view': 'תצוגה פשוטה',
  Spending: 'הוצאות', 'Fixed this month': 'קבועות החודש', Budget: 'תקציב', Trends: 'מגמות', 'Cash flow': 'תזרים', 'Insights & alerts': 'תובנות והתראות', 'Ways to save': 'איפה אפשר לחסוך',
  Review: 'שאלות פתוחות', 'Events & tags': 'אירועים ותגיות', Income: 'הכנסות', 'Net worth': 'שווי נקי', 'Savings goals': 'יעדי חיסכון', Investments: 'השקעות', 'Pension & funds': 'פנסיה וקופות',
  Insurance: 'ביטוח', Businesses: 'עסקים', Categories: 'קטגוריות', 'People & entries': 'אנשים ורישום ידני', Ask: 'לשאול', Settings: 'הגדרות', 'Sign out': 'יציאה', 'Demo data': 'נתוני הדגמה',
  Money: 'כסף', Plan: 'תכנון', Wealth: 'נכסים', Setup: 'הגדרה', 'Previous month': 'החודש הקודם', 'Next month': 'החודש הבא', 'Jump to this month': 'לחודש הנוכחי', Alerts: 'התראות', 'Open menu': 'פתיחת התפריט', 'Close menu': 'סגירת התפריט',
  // common
  Save: 'שמירה', Saved: 'נשמר', Add: 'הוספה', Edit: 'עריכה', Delete: 'מחיקה', Cancel: 'ביטול', Name: 'שם', Amount: 'סכום', Month: 'חודש', Uncategorized: 'ללא קטגוריה', 'Choose…': 'בחירה…', Other: 'אחר',
  '{n} months': '{n} חודשים', '{n} years': '{n} שנים', '1 month': 'חודש אחד', 'a month': 'בחודש',
  // home
  'Last synced {d} · {n} accounts': 'סנכרון אחרון {d} · {n} חשבונות', 'Are we still losing money each month?': 'האם אנחנו עדיין מפסידים כסף כל חודש?',
  'Yes. A usual month loses {x}.': 'כן. בחודש רגיל נגרעים {x}.', 'No. A usual month leaves {x}.': 'לא. בחודש רגיל נשארים {x}.', 'Not enough history to say yet.': 'עוד אין מספיק היסטוריה כדי לדעת.',
  'Last full month': 'החודש המלא האחרון', 'This month so far': 'החודש עד עכשיו', 'Average, last {n} months': 'ממוצע {n} חודשים', 'in {a} · out {b}': 'נכנס {a} · יצא {b}',
  'Debt-free': 'בלי חובות', 'No date yet': 'עוד אין תאריך', 'No debts. Well done.': 'אין חובות. כל הכבוד.', 'See the plan': 'לתוכנית', 'in {t}, if the plan holds': 'בעוד {t}, אם עומדים בתוכנית',
  'The payments don’t cover the interest yet.': 'התשלומים עוד לא מכסים את הריבית.', 'Money not spent since {d}': 'כסף שלא הוצאנו מאז {d}', 'More spent than usual since {d}': 'הוצאנו יותר מהרגיל מאז {d}',
  'Day-to-day spending: {a} a week in the last 2 weeks, {b} before.': 'הוצאות יומיומיות: {a} בשבוע בשבועיים האחרונים, {b} לפני כן.', 'See it week by week': 'לפירוט שבוע אחרי שבוע',
  'You can spend today': 'אפשר להוציא היום', '{n} days left in the month': 'נשארו {n} ימים בחודש', 'Budget left': 'נשאר בתקציב', '{a} of {b} spent': 'הוצאנו {a} מתוך {b}', 'In the bank': 'בבנק', 'Debt {x}': 'חובות {x}',
  'Spent this month': 'הוצאנו החודש', '{n} over budget': '{n} קטגוריות בחריגה', 'All within budget': 'הכול בתוך התקציב', 'The one thing this week': 'הדבר האחד לשבוע הזה', 'Net position over time': 'המצב נטו לאורך זמן',
  'Not enough history yet.': 'עוד אין מספיק היסטוריה.', 'Spending by weekday': 'הוצאות לפי יום בשבוע', 'Budgets closest to the limit': 'התקציבים הקרובים לתקרה', 'Recent transactions': 'תנועות אחרונות', 'No budgets yet.': 'עוד אין תקציבים.',
  'Set a budget': 'קביעת תקציב', Connections: 'חיבורים', '{n} need attention': '{n} דורשים טיפול', 'all working': 'הכול עובד', 'Last good sync {t}': 'סנכרון תקין אחרון {t}', never: 'אף פעם', 'under an hour ago': 'לפני פחות משעה', '{n} h ago': 'לפני {n} שעות', '{n} days ago': 'לפני {n} ימים', 'failed {n}×': 'נכשל {n} פעמים', paused: 'מושהה',
  'the site wants a new password': 'האתר מבקש סיסמה חדשה', 'password rejected': 'הסיסמה נדחתה', 'sign-in failed, check the password': 'הכניסה נכשלה, כדאי לבדוק את הסיסמה', 'account locked': 'החשבון נעול', 'the site was too slow': 'האתר היה איטי מדי', 'the sync could not run': 'הסנכרון לא רץ', 'no Chrome or Edge found': 'לא נמצא Chrome או Edge',
  'Welcome. Let’s get your first numbers in.': 'ברוכים הבאים. בואו נכניס את המספרים הראשונים.', 'Connect a bank or card: run "npm run bank", then "npm run sync".': 'לחיבור בנק או כרטיס: מריצים npm run bank ואז npm run sync.',
  'Add your loans on the Debt-free plan page.': 'מוסיפים את ההלוואות בעמוד התוכנית לחיסול החובות.', 'Choose the day your month starts in Settings.': 'בוחרים בהגדרות באיזה יום מתחיל החודש.',
  Sunday: 'ראשון', Monday: 'שני', Tuesday: 'שלישי', Wednesday: 'רביעי', Thursday: 'חמישי', Friday: 'שישי', Saturday: 'שבת',
  // plan
  'When you will be out of debt, and what gets you there sooner': 'מתי יוצאים מהחובות, ומה מקרב את זה', 'Debt-free in': 'בלי חובות ב־', 'Not with these payments': 'לא עם התשלומים האלה',
  'Total owed': 'סך החובות', 'Interest until then': 'ריבית עד אז', 'Compared with changing nothing': 'לעומת לא לשנות כלום', '{t} sooner': '{t} מוקדם יותר', 'saves {x} in interest': 'חוסך {x} בריבית',
  'Without a plan some debts never clear.': 'בלי תוכנית, חלק מהחובות לא נסגרים אף פעם.', 'Try an extra amount each month, below.': 'אפשר לנסות תוספת חודשית, כאן למטה.', 'It has an end': 'יש לזה סוף', 'Extra each month': 'תוספת בכל חודש', 'On top of the normal payments. When a debt clears, its payment moves on to the next one.': 'מעבר לתשלומים הרגילים. כשחוב נסגר, התשלום שלו עובר לחוב הבא.',
  'Which debt first?': 'איזה חוב קודם?', 'Highest interest': 'הריבית הגבוהה', 'Smallest balance': 'החוב הקטן', 'Highest interest first costs the least. Smallest first gives a quick win.': 'הריבית הגבוהה קודם עולה הכי פחות. החוב הקטן קודם נותן הצלחה מהירה.',
  'The other way: {d}, {x} interest.': 'בדרך השנייה: {d}, ריבית של {x}.', 'Include the mortgage': 'לכלול את המשכנתא', 'Save this plan': 'שמירת התוכנית', 'What you owe, month by month': 'כמה נשאר לשלם, חודש אחרי חודש', 'With the plan': 'עם התוכנית', 'Changing nothing': 'בלי לשנות כלום',
  'The order they clear': 'הסדר שבו החובות נסגרים', 'One-off money': 'סכומים חד־פעמיים', 'A bonus, a tax refund, a gift: which month, and how much goes to debt.': 'בונוס, החזר מס, מתנה: באיזה חודש, וכמה הולך לחובות.', 'What for (optional)': 'ממה (לא חובה)',
  'Your debts': 'החובות', 'Add a debt': 'הוספת חוב', 'Edit debt': 'עריכת חוב', 'No debts here yet. Add a loan, and an overdraft shows up by itself.': 'עוד אין כאן חובות. הוסיפו הלוואה; מינוס בבנק מופיע לבד.',
  Lender: 'מלווה', Kind: 'סוג', 'Balance (₪)': 'יתרה (₪)', 'Payment a month (₪)': 'תשלום חודשי (₪)', 'Interest, % a year': 'ריבית שנתית, %', 'Payments left': 'תשלומים שנותרו', 'Follow a synced account': 'לפי חשבון מסונכרן', 'No, I’ll update it': 'לא, אעדכן ידנית', Note: 'הערה',
  loan: 'הלוואה', mortgage: 'משכנתא', card: 'כרטיס אשראי', family: 'הלוואה מהמשפחה', overdraft: 'מינוס', other: 'אחר', 'no rate set': 'לא הוגדרה ריבית', '{x}% a year': '{x}% בשנה', '{x} a month': '{x} בחודש', 'read from your bank balance': 'נקרא מיתרת הבנק', '{n} payments left': 'נותרו {n} תשלומים',
  'A usual month loses {x}. Until that stops, this date is a hope and not a plan.': 'בחודש רגיל נגרעים {x}. עד שזה נעצר, התאריך הזה הוא תקווה ולא תוכנית.', 'A usual month leaves {x}, which is less than the extra in this plan.': 'בחודש רגיל נשארים {x}, פחות מהתוספת שבתוכנית.',
  'No interest rate is set for {n}, so it is counted as 0%.': 'לא הוגדרה ריבית עבור {n}, ולכן היא מחושבת כ־0%.', 'The overdraft rate is a guess ({x}%). Put yours in Settings.': 'ריבית המינוס היא הערכה ({x}%). אפשר להזין את שלכם בהגדרות.', 'This is arithmetic, not financial advice.': 'זהו חישוב, לא ייעוץ פיננסי.', 'Delete "{n}"?': 'למחוק את "{n}"?',
  // family
  'The page to go through together': 'העמוד שעוברים עליו ביחד', 'Money in and money out': 'כסף נכנס וכסף יוצא', 'Money in': 'נכנס', 'Money out': 'יוצא', 'Where the money goes': 'לאן הולך הכסף', 'Average a month over the last {n} full months': 'ממוצע חודשי ב־{n} החודשים המלאים האחרונים',
  'Day-to-day spending, week by week': 'הוצאות יומיומיות, שבוע אחרי שבוע', 'Without fixed costs such as rent, loans and insurance. The last bar is this week so far.': 'בלי הוצאות קבועות כמו שכר דירה, הלוואות וביטוח. העמודה האחרונה היא השבוע עד עכשיו.', 'What changed': 'מה השתנה',
  '{x} less': '{x} פחות', '{x} more': '{x} יותר', 'What we agreed': 'מה סיכמנו', 'Our goal': 'המטרה שלנו', 'What we cut': 'על מה מוותרים', 'What we’re cutting': 'על מה מוותרים', 'Milestones': 'אבני דרך', 'Together: {x} a month': 'ביחד: {x} בחודש', 'Nothing written yet. Write what you decide together.': 'עוד לא נכתב כלום. כתבו מה החלטתם ביחד.',
  'Saves a month (₪)': 'חוסך בחודש (₪)', When: 'מתי', What: 'מה', Done: 'סיום', 'Needs about three months of history.': 'צריך בערך שלושה חודשי היסטוריה.',
  // simple
  'You can spend today, and stay on budget': 'אפשר להוציא היום ולהישאר בתקציב', 'Nothing more today': 'היום כבר לא', 'The month’s budget is used up. Every day without spending helps.': 'התקציב של החודש נגמר. כל יום בלי הוצאות עוזר.', '{a} left until {d}': 'נשארו {a} עד {d}', 'Still to be charged': 'עוד צפוי לרדת', 'Set a budget first, and this page will tell you how much you can spend each day.': 'קודם קובעים תקציב, ואז העמוד הזה יגיד כמה אפשר להוציא בכל יום.',
  // budget
  '{a} of {b} · {p}% of the month gone': '{a} מתוך {b} · עברו {p}% מהחודש', 'Most used': 'הכי מנוצלים', 'A–Z': 'לפי שם', 'Can I afford it?': 'אפשר להרשות את זה?', 'Amount in ₪': 'סכום ב־₪', yes: 'כן', tight: 'גבולי', no: 'לא', '{x} of': '{x} מתוך', 'Spent with no budget': 'הוצאות בלי תקציב', 'Remove the {c} budget?': 'להסיר את התקציב של {c}?',
  'Add a budget': 'הוספת תקציב', Category: 'קטגוריה', 'Limit a month (₪)': 'תקרה חודשית (₪)', 'No budgets yet. Add one, or start from what you usually spend.': 'עוד אין תקציבים. אפשר להוסיף אחד, או להתחיל ממה שמוציאים בדרך כלל.',
  // spending
  '{n} transactions': '{n} תנועות', 'Search description': 'חיפוש לפי תיאור', 'All categories': 'כל הקטגוריות', Everyone: 'כולם', 'Show money moved (bills, transfers)': 'להציג גם העברות וחיובי כרטיס', 'Spent:': 'הוצאנו:', 'No transactions match.': 'אין תנועות מתאימות.', 'payment {a}/{b}': 'תשלום {a}/{b}', pending: 'ממתין', 'Own transfer': 'העברה עצמית', 'Card payment': 'חיוב כרטיס', 'Card bill': 'חיוב כרטיס', Lending: 'הלוואה', 'Not counted': 'לא נספר',
  'Accuracy check': 'בדיקת דיוק', 'Installment plans': 'תשלומים', 'Maaser & donations': 'מעשר ותרומות', 'Count these as spending': 'לספור אותם כהוצאה', Giving: 'נתינה',
  // review
  'Quick questions that make every number more accurate': 'שאלות קצרות שהופכות כל מספר למדויק יותר', 'All caught up. Nothing needs your attention.': 'הכול מעודכן. אין שאלות פתוחות.', '{n} times · average {a} · total {b} · last {d}': '{n} פעמים · ממוצע {a} · סך הכול {b} · אחרון {d}', 'Which category is this?': 'לאיזו קטגוריה זה שייך?', 'Not spending: our own transfer': 'לא הוצאה: העברה שלנו', 'Not spending: a loan to someone': 'לא הוצאה: הלוואה למישהו', Skip: 'דילוג',
  // settings
  'How your month, your groups and your numbers work': 'איך עובדים החודש, הקבוצות והמספרים', 'The basics': 'הבסיס', Language: 'שפה', 'The month starts on day': 'החודש מתחיל ביום', 'Match it to your payday or your card billing day.': 'אפשר להתאים ליום המשכורת או ליום החיוב בכרטיס.', 'Household name (optional)': 'שם המשפחה (לא חובה)', 'Overdraft interest, % a year': 'ריבית על המינוס, % בשנה', 'Leave empty to use a guess of 10%.': 'אם משאירים ריק, נעשה שימוש בהערכה של 10%.',
  'Spending groups': 'קבוצות הוצאה', 'Used on the Family page. A transaction joins the first group whose word is in its description, then the first group with its category.': 'לעמוד המשפחתי. תנועה נכנסת לקבוצה הראשונה שאחת המילים שלה מופיעה בתיאור, ואחר כך לקבוצה הראשונה עם הקטגוריה שלה.', 'Words in the description': 'מילים בתיאור', 'Fixed cost': 'הוצאה קבועה', 'Add a group': 'הוספת קבוצה', 'Save groups': 'שמירת הקבוצות', 'Back to the defaults': 'חזרה לברירת המחדל',
  'Not counted as spending': 'לא נספר כהוצאה', 'Bank rows with these words are money moving, not spending. Delete one and its rows count again.': 'תנועות עם המילים האלה הן העברת כסף ולא הוצאה. אם מוחקים כלל, התנועות שלו נספרות שוב.', 'card bill': 'חיוב כרטיס', '{n} rows count again': '{n} תנועות נספרות שוב', 'Separate with commas': 'להפריד בפסיקים',
  // default group names
  'Mortgage and rent': 'משכנתא ושכר דירה', 'Loan repayments': 'החזרי הלוואות', 'Bank interest and fees': 'ריבית ועמלות בנק', 'Municipality, water, electricity': 'ארנונה, מים, חשמל', 'Food and groceries': 'אוכל וסופר', 'Eating out and deliveries': 'מסעדות ומשלוחים', 'Children and education': 'ילדים וחינוך', Clothes: 'בגדים', 'Phone, internet, computers': 'טלפון, אינטרנט, מחשבים', 'Health and pharmacy': 'בריאות ובית מרקחת', 'Car and transport': 'רכב ותחבורה', 'Leisure and travel': 'פנאי וטיולים', Cash: 'מזומן', 'Transfers to people': 'העברות לאנשים',
  // categories
  Groceries: 'סופר', 'Food & Drink': 'מזון ומשקאות', Restaurants: 'מסעדות', 'Restaurants & Cafes': 'מסעדות ובתי קפה', 'Fast Food': 'מזון מהיר', Transport: 'תחבורה', 'Car & Transport': 'רכב ותחבורה', 'Fuel & Utilities': 'דלק, חשמל וגז', Energy: 'אנרגיה', Pharmacy: 'בית מרקחת', Health: 'בריאות', Kids: 'ילדים', Education: 'חינוך', 'Home & Furniture': 'בית וריהוט', 'Home Decor': 'עיצוב הבית', Clothing: 'ביגוד', 'Books & Print': 'ספרים', 'Leisure & Sport': 'פנאי וספורט', Leisure: 'פנאי', 'Office Supplies': 'ציוד משרדי', Electronics: 'אלקטרוניקה', 'Municipality & Gov': 'עירייה וממשלה', Telecom: 'תקשורת', 'Telecom & Computers': 'תקשורת ומחשבים', Computers: 'מחשבים', Charity: 'צדקה', Institutions: 'מוסדות', Transfers: 'העברות', Travel: 'נסיעות', 'Rent & Housing': 'דיור', 'Loan & Mortgage': 'הלוואות ומשכנתא', 'Bank fees': 'עמלות בנק', Utilities: 'חשבונות הבית', 'Personal Care': 'טיפוח', 'Department Stores': 'חנויות כלבו',
};

export function tr(text: string, vars?: Record<string, string | number>): string {
  let s = (app.language === 'he' && HE[text]) || text;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
/** "7 months", "3.5 years" */
export const span = (months: number) =>
  months === 1 ? tr('1 month') : months < 24 ? tr('{n} months', { n: months }) : tr('{n} years', { n: (months / 12).toFixed(1).replace('.0', '') });
