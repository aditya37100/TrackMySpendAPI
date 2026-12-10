function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a safe MongoDB query for totalexpense / totalincome without exposing
 * raw req.query strings or objects to $regex injection or ReDoS.
 */
function buildTotalQuery(filters = {}) {
  const { userId, year, month, day, category } = filters;
  if (!userId) {
    throw new Error('userId is required');
  }

  const query = { userId };

  if (category !== undefined && category !== '') {
    if (typeof category !== 'string') {
      throw new Error('Invalid category filter');
    }
    query.category = { $regex: escapeRegex(category.trim()), $options: 'i' };
  }

  let yearPattern = '\\d{4}';
  let monthPattern = '\\d{2}';
  let hasDateFilter = false;

  if (year !== undefined && year !== '') {
    if (typeof year !== 'string' || !/^\d{4}$/.test(year.trim())) {
      throw new Error('Invalid year filter');
    }
    yearPattern = year.trim();
    hasDateFilter = true;
  }

  if (month !== undefined && month !== '') {
    if (typeof month !== 'string' || !/^(0?[1-9]|1[0-2])$/.test(month.trim())) {
      throw new Error('Invalid month filter');
    }
    monthPattern = month.trim().padStart(2, '0');
    hasDateFilter = true;
  }

  if (day !== undefined && day !== '') {
    if (typeof day !== 'string' || !/^(0?[1-9]|[12]\d|3[01])$/.test(day.trim())) {
      throw new Error('Invalid day filter');
    }
    const dd = day.trim().padStart(2, '0');
    query.date = { $regex: `^${yearPattern}-${monthPattern}-${dd}$` };
  } else if (hasDateFilter) {
    query.date = { $regex: `^${yearPattern}-${monthPattern}-` };
  }

  return query;
}

module.exports = { buildTotalQuery, escapeRegex };
