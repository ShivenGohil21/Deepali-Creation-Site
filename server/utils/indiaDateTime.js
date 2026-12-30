const INDIA_TIME_ZONE = 'Asia/Kolkata';
const INDIA_OFFSET_MINUTES = 330;

// Use the server's NTP-synced UTC clock and convert to Asia/Kolkata locally
// so sales never block or fail on an external time API.
const getCurrentIndianTime = () => new Date();

const getIndianDateParts = (date) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: INDIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

const getSaleDateFields = (date) => {
  const parts = getIndianDateParts(date);
  return {
    saleDate: `${parts.year}-${parts.month}-${parts.day}`,
    saleTime: `${parts.hour}:${parts.minute}`,
    saleMonth: new Intl.DateTimeFormat('en-IN', {
      timeZone: INDIA_TIME_ZONE,
      month: 'long'
    }).format(date),
    saleYear: Number(parts.year)
  };
};

const getSaleTimestamp = (dateInput, now = new Date()) => {
  if (!dateInput) return now;

  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateInput);
  if (!dateOnlyMatch) {
    const parsedDate = new Date(dateInput);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new Error('Invalid sale date');
    }
    return parsedDate;
  }

  const [, yearString, monthString, dayString] = dateOnlyMatch;
  const year = Number(yearString);
  const month = Number(monthString);
  const day = Number(dayString);
  const selectedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    selectedDate.getUTCFullYear() !== year ||
    selectedDate.getUTCMonth() !== month - 1 ||
    selectedDate.getUTCDate() !== day
  ) {
    throw new Error('Invalid sale date');
  }

  const currentTime = getIndianDateParts(now);
  const selectedDateTimeUtc = Date.UTC(
    year,
    month - 1,
    day,
    Number(currentTime.hour),
    Number(currentTime.minute),
    Number(currentTime.second),
    now.getUTCMilliseconds()
  ) - INDIA_OFFSET_MINUTES * 60 * 1000;

  return new Date(selectedDateTimeUtc);
};

module.exports = { getCurrentIndianTime, getSaleDateFields, getSaleTimestamp };
