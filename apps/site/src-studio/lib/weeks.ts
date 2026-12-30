// Weeks and months of posts, worked out from the date alone, so nothing here needs the data (or upkeep).
const DAY = 864e5;
const EPOCH = Date.UTC(2026, 0, 5); // a Monday: weeks are counted from here, so the lists never restart in January

export const mondayOf = (d: Date) => new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);
export const weekNo = (d: Date) => Math.floor((d.getTime() - EPOCH) / (7 * DAY));

// The month in review goes out on the first Friday of a month and covers the month before that Friday. Every studio
// built in one week gives the same month
export function reviewedMonth(today: Date) {
  const friday = new Date(mondayOf(today).getTime() + 4 * DAY);
  return new Date(Date.UTC(friday.getUTCFullYear(), friday.getUTCMonth() - 1, 1));
}
