// חיבור לענן (Supabase).
// אם שני השדות ריקים, האפליקציה עובדת ב"מצב מקומי": הנתונים נשמרים רק בדפדפן הזה.
// המפתח כאן הוא ה-publishable key של הפרויקט. הוא מיועד לדפדפן ובטוח לפרסום:
// ההגנה על הנתונים נעשית בעזרת חוקי ה-RLS שבקובץ supabase/schema.sql.
// לעולם לא לשים כאן את המפתח הסודי (secret / service_role).
export const SUPABASE_URL = 'https://xwrrjgyzexliuxsrxmac.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_WozYGU6iLixXqPJMnsh9yQ_WggPJsOM';
