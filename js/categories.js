// קטגוריות ברירת מחדל. אם משנים כאן – לעדכן גם את seed_categories ב-supabase/schema.sql
export const DEFAULT_CATEGORIES = [
  { name: 'מזון', kind: 'expense', icon: '🛒', color: '#4CB98F' },
  { name: 'מסעדות', kind: 'expense', icon: '🍔', color: '#F4A261' },
  { name: 'אלכוהול', kind: 'expense', icon: '🍷', color: '#A23B5B' },
  { name: 'דלק ותחבורה', kind: 'expense', icon: '⛽', color: '#5B8DEF' },
  { name: 'דיור', kind: 'expense', icon: '🏠', color: '#E76F51' },
  { name: 'חשבונות', kind: 'expense', icon: '💡', color: '#E9B949' },
  { name: 'בילויים', kind: 'expense', icon: '🎉', color: '#B57EDC' },
  { name: 'קניות', kind: 'expense', icon: '🛍️', color: '#EF7EB0' },
  { name: 'בריאות', kind: 'expense', icon: '💊', color: '#3FB6D9' },
  { name: 'מנויים', kind: 'expense', icon: '📱', color: '#7D8BA6' },
  { name: 'אחר', kind: 'expense', icon: '📦', color: '#A3B18A' },
  { name: 'משכורת', kind: 'income', icon: '💼', color: '#2A9D8F' },
  { name: 'bit / העברה', kind: 'income', icon: '📲', color: '#5B8DEF' },
  { name: 'מזומן', kind: 'income', icon: '💵', color: '#7FB77E' },
  { name: 'אחר', kind: 'income', icon: '✨', color: '#B8A1E3' },
];

export const PALETTE = [
  '#4CB98F', '#F4A261', '#5B8DEF', '#E76F51', '#E9B949', '#B57EDC',
  '#EF7EB0', '#3FB6D9', '#7D8BA6', '#A3B18A', '#2A9D8F', '#FF8FA3',
];

export const EMOJIS = [
  '🛒', '🍔', '☕', '⛽', '🚌', '🚗', '🏠', '💡', '💧', '📱', '🌐', '🎉',
  '🎬', '🛍️', '👕', '💊', '🏋️', '✂️', '🐶', '👶', '🎓', '📚', '🎁', '✈️',
  '🔧', '💳', '📦', '💼', '📲', '💵', '✨', '💰', '🏦', '❤️', '🍷', '🚬',
];

export const METHODS = [
  { id: 'cash', label: 'מזומן', icon: '💵' },
  { id: 'credit', label: 'אשראי', icon: '💳' },
  { id: 'bit', label: 'bit', icon: '📲' },
  { id: 'transfer', label: 'העברה', icon: '🏦' },
];

// מי שילם – מופיע רק בארנק משק הבית. הצבע משמש בכרטיס ההשוואה.
export const PAYERS = [
  { name: 'יואב', color: '#5B8DEF' },
  { name: 'גיה', color: '#EF7EB0' },
];
