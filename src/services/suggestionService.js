const { loadHolidays } = require('../utils/dataParser');
const { tSuggestion } = require('../utils/translator');
const { formatDate, parseDate, daysBetween, getDayName, isWeekend, getLongDateName } = require('../utils/dateHelpers');

const formatLeaveDates = (dates, language) => {
    const formatted = dates.map(date => getLongDateName(date, language));
    if (formatted.length <= 1) return formatted[0] || '';
    return formatted.join(language === 'en' ? ' and ' : ' dan ');
}

const generateSuggestions = (year = new Date().getFullYear(), maxLeaveDays = 5, lang = 'id') => {
    const language = lang || 'id';
    const allHolidays = loadHolidays();
    const yearHolidays = allHolidays.filter(h => h.date.startsWith(year.toString()));
    const suggestions = [];

    for (const holiday of yearHolidays) {
        const weekendInfo = isHolidayNearWeekend(holiday, language);

        if (weekendInfo.isNearWeekend) {
            // suggestedDay can be null (free Monday) or array (Wed: Mon+Tue)
            const suggestedLeaveDates = weekendInfo.suggestedDay === null
                ? []
                : Array.isArray(weekendInfo.suggestedDay)
                    ? weekendInfo.suggestedDay
                    : [weekendInfo.suggestedDay];

            suggestions.push({
                holiday: {
                    date: holiday.date,
                    day: getDayName(holiday.date, language),
                    name: holiday.name[language] || holiday.name['id'],
                    is_joint: holiday.is_joint
                },
                suggested_leave_dates: suggestedLeaveDates,
                leave_days_required: weekendInfo.leaveDaysRequired,
                total_days_off: weekendInfo.totalDaysOff,
                period: {
                    start: weekendInfo.periodStart,
                    end: weekendInfo.periodEnd
                },
                reason: weekendInfo.reason
            });
        }
    }

    const bridges = findHolidayBridges(yearHolidays, language);
    for (const bridge of bridges) {
        const fromHoliday = yearHolidays.find(h => h.date === bridge.from);
        const toHoliday = yearHolidays.find(h => h.date === bridge.to);

        suggestions.push({
            holiday: {
                date: fromHoliday.date,
                day: getDayName(fromHoliday.date, language),
                name: fromHoliday.name[language] || fromHoliday.name['id'],
                is_joint: fromHoliday.is_joint
            },
            suggested_leave_dates: bridge.bridgeDates,
            leave_days_required: bridge.leaveDaysRequired,
            total_days_off: bridge.gapDays + 1,
            period: { start: bridge.from, end: bridge.to },
            reason: tSuggestion('bridge_between_holidays', language, {
                days: bridge.leaveDaysRequired,
                leave_dates: formatLeaveDates(bridge.bridgeDates, language),
                holiday1: fromHoliday.name[language] || fromHoliday.name['id'],
                holiday2: toHoliday.name[language] || toHoliday.name['id'],
                total: bridge.gapDays + 1
            })
        });
    }

    const deduped = filterOverlappingSuggestions(suggestions);

    deduped.sort((a, b) => {
        const efficiencyA = a.total_days_off / a.leave_days_required;
        const efficiencyB = b.total_days_off / b.leave_days_required;
        return efficiencyB - efficiencyA;
    });

    return deduped.filter(s => s.leave_days_required <= maxLeaveDays);
}

const filterOverlappingSuggestions = (suggestions) => {
    const samePeriod = (a, b) => a.period.start === b.period.start && a.period.end === b.period.end;
    const sameLeaveDates = (a, b) => a.length === b.length && a.every(d => b.includes(d));

    return suggestions.filter((suggestion, i) => !suggestions.some((other, j) => {
        if (i === j) return false;

        const periodCovers = other.period.start <= suggestion.period.start &&
            other.period.end >= suggestion.period.end;
        const leaveCovers = suggestion.suggested_leave_dates.every(d =>
            other.suggested_leave_dates.includes(d));

        if (!periodCovers || !leaveCovers) return false;
        if (other.leave_days_required > suggestion.leave_days_required) return false;

        const identical = samePeriod(suggestion, other) &&
            sameLeaveDates(suggestion.suggested_leave_dates, other.suggested_leave_dates);

        // Identical suggestions: keep the first one, drop the rest.
        return identical ? j < i : true;
    }));
}

const isHolidayNearWeekend = (holiday, lang = 'id') => {
    const language = lang || 'id';
    const date = parseDate(holiday.date);
    const dayOfWeek = date.getDay();

    if (dayOfWeek === 4) {
        const startDate = new Date(date);
        const endDate = new Date(date)
        const suggestedDate = new Date(date);

        endDate.setDate(date.getDate() + 3)
        suggestedDate.setDate(date.getDate() + 1);

        return {
            isNearWeekend: true,
            suggestedDay: formatDate(suggestedDate),
            periodStart: formatDate(startDate),
            periodEnd: formatDate(endDate),
            totalDaysOff: 4,
            leaveDaysRequired: 1,
            reason: tSuggestion('thursday_before_weekend', language),
        }
    }

    if (dayOfWeek === 5) {
        const startDate = new Date(date);
        const endDate = new Date(date)
        const suggestedDate = new Date(date);

        endDate.setDate(date.getDate() + 3)
        suggestedDate.setDate(date.getDate() + 3);

        return {
            isNearWeekend: true,
            suggestedDay: formatDate(suggestedDate),
            periodStart: formatDate(startDate),
            periodEnd: formatDate(endDate),
            totalDaysOff: 4,
            leaveDaysRequired: 1,
            reason: tSuggestion('friday_before_weekend', language),
        }
    }

    if (dayOfWeek === 1) {
        // Holiday is Monday — natural 3-day weekend (Sat + Sun + Mon).
        // No leave required, but worth surfacing as a top suggestion.
        const startDate = new Date(date);
        startDate.setDate(date.getDate() - 2); // Saturday

        return {
            isNearWeekend: true,
            suggestedDay: null,
            periodStart: formatDate(startDate),
            periodEnd: formatDate(date),
            totalDaysOff: 3,
            leaveDaysRequired: 0,
            reason: tSuggestion('monday_after_weekend', language),
        }
    }

    if (dayOfWeek === 2) {
        // Holiday is Tuesday — take Monday off to bridge weekend with holiday.
        const startDate = new Date(date);
        startDate.setDate(date.getDate() - 3); // Saturday

        const suggestedDate = new Date(date);
        suggestedDate.setDate(date.getDate() - 1); // Monday

        return {
            isNearWeekend: true,
            suggestedDay: formatDate(suggestedDate),
            periodStart: formatDate(startDate),
            periodEnd: formatDate(date),
            totalDaysOff: 4,
            leaveDaysRequired: 1,
            reason: tSuggestion('tuesday_after_weekend', language),
        }
    }

    if (dayOfWeek === 3) {
        // Holiday is Wednesday — take Mon + Tue off for a 5-day weekend.
        const startDate = new Date(date);
        startDate.setDate(date.getDate() - 4); // Saturday

        const suggestedDate1 = new Date(date);
        suggestedDate1.setDate(date.getDate() - 2); // Monday

        const suggestedDate2 = new Date(date);
        suggestedDate2.setDate(date.getDate() - 1); // Tuesday

        return {
            isNearWeekend: true,
            suggestedDay: [formatDate(suggestedDate1), formatDate(suggestedDate2)],
            periodStart: formatDate(startDate),
            periodEnd: formatDate(date),
            totalDaysOff: 5,
            leaveDaysRequired: 2,
            reason: tSuggestion('wednesday_after_weekend', language),
        }
    }

    return {
        isNearWeekend: false,
        suggestedDay: null,
        reason: null
    }
}

const findHolidayBridges = (holidays) => {
    const bridges = [];

    for (let i = 0; i < holidays.length - 1; i++) {
        const current = parseDate(holidays[i].date);
        const next = parseDate(holidays[i + 1].date);
        const gap = daysBetween(current, next);

        if (gap >= 1) {
            const bridgeDates = [];
            let actualLeaveDays = 0;

            for (let j = 1; j < gap; j++) {
                const bridgeDate = new Date(current);
                bridgeDate.setDate(current.getDate() + j);
                if (!isWeekend(bridgeDate)) {
                    bridgeDates.push(formatDate(bridgeDate));
                    actualLeaveDays++;
                }
            }

            // Only include if there are actual work days to take off, and the
            // bridge cost stays within 2 leave days (same max as a Wednesday).
            if (actualLeaveDays > 0 && actualLeaveDays <= 2) {
                bridges.push({
                    from: holidays[i].date,
                    to: holidays[i + 1].date,
                    gapDays: gap,
                    bridgeDates: bridgeDates,
                    leaveDaysRequired: actualLeaveDays
                });
            }
        }
    }

    return bridges;
};

module.exports = {
    generateSuggestions,
    isHolidayNearWeekend,
    findHolidayBridges
};
