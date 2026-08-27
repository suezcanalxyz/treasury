export const parseTs = (ts) => {
  if (!ts) return Date.now();
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? parsed : Date.now();
};

export const clamp = (value, min, max) => {
  if (value === null || value === undefined) return null;
  return Math.min(Math.max(value, min), max);
};
