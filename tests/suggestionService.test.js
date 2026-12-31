const { isHolidayNearWeekend, generateSuggestions, findHolidayBridges } = require('../src/services/suggestionService');

describe('isHolidayNearWeekend', () => {
    describe('Thursday (dayOfWeek === 4)', () => {
        // 2024-05-09 is a Thursday (Ascension Day)
        test('Thursday holiday suggests taking Friday off', () => {
            const result = isHolidayNearWeekend({ date: '2024-05-09' }, 'en');
            expect(result.isNearWeekend).toBe(true);
            expect(result.suggestedDay).toBe('2024-05-10');
            expect(result.leaveDaysRequired).toBe(1);
            expect(result.totalDaysOff).toBe(4);
        });
    });

    describe('Friday (dayOfWeek === 5)', () => {
        // 2024-08-09 is a Friday
        test('Friday holiday suggests taking Monday off', () => {
            const result = isHolidayNearWeekend({ date: '2024-08-09' }, 'en');
            expect(result.isNearWeekend).toBe(true);
            expect(result.suggestedDay).toBe('2024-08-12');
            expect(result.leaveDaysRequired).toBe(1);
            expect(result.totalDaysOff).toBe(4);
        });
    });

    describe('Monday (dayOfWeek === 1)', () => {
        // 2026-08-17 is a Monday (Independence Day)
        test('Monday holiday extends the weekend for free', () => {
            const result = isHolidayNearWeekend({ date: '2026-08-17' }, 'en');
            expect(result.isNearWeekend).toBe(true);
            expect(result.suggestedDay).toBeNull();
            expect(result.leaveDaysRequired).toBe(0);
            expect(result.totalDaysOff).toBe(3);
            expect(result.periodStart).toBe('2026-08-15'); // Saturday
            expect(result.periodEnd).toBe('2026-08-17');   // Monday
        });
    });

    describe('Tuesday (dayOfWeek === 2)', () => {
        // 2026-08-25 is a Tuesday (Maulid Nabi Muhammad S.A.W.)
        // The bug: this case is currently NOT handled.
        test('Tuesday holiday suggests taking Monday off', () => {
            const result = isHolidayNearWeekend({ date: '2026-08-25' }, 'en');
            expect(result.isNearWeekend).toBe(true);
            expect(result.suggestedDay).toBe('2026-08-24');
            expect(result.leaveDaysRequired).toBe(1);
            expect(result.totalDaysOff).toBe(4);
            expect(result.periodStart).toBe('2026-08-22'); // Saturday
            expect(result.periodEnd).toBe('2026-08-25');   // Tuesday
        });
    });

    describe('Wednesday (dayOfWeek === 3)', () => {
        // 2024-09-18 is a Wednesday
        test('Wednesday holiday suggests taking Monday and Tuesday off', () => {
            const result = isHolidayNearWeekend({ date: '2024-09-18' }, 'en');
            expect(result.isNearWeekend).toBe(true);
            // Two leave days required: Mon (2024-09-16) and Tue (2024-09-17)
            expect(result.leaveDaysRequired).toBe(2);
            expect(result.totalDaysOff).toBe(5);
        });
    });

    describe('non-weekend-adjacent days', () => {
        // 2026-05-01 is a Friday (still handled by existing Friday branch)
        // Skip-day in middle of the week should not be marked as near-weekend.
        test('Tuesday that is mid-week (not after a weekend) is not near weekend', () => {
            // This case shouldn't actually happen for Indonesian public holidays,
            // but verifies the logic isn't over-eager. Use a Sunday — already
            // covered separately by bridge logic.
            const result = isHolidayNearWeekend({ date: '2024-04-14' }, 'en'); // Sunday
            expect(result.isNearWeekend).toBe(false);
        });
    });
});

describe('generateSuggestions for 2026', () => {
    test('produces a suggestion for 2026-08-25 (Tuesday Maulid)', () => {
        const suggestions = generateSuggestions(2026, 5, 'en');
        const aug25 = suggestions.filter(s => s.holiday.date === '2026-08-25');
        expect(aug25.length).toBeGreaterThan(0);
        const s = aug25[0];
        expect(s.suggested_leave_dates).toContain('2026-08-24');
        expect(s.leave_days_required).toBe(1);
        expect(s.total_days_off).toBe(4);
    });

    test('produces a suggestion for 2026-08-17 (Monday Independence Day)', () => {
        const suggestions = generateSuggestions(2026, 5, 'en');
        const aug17 = suggestions.filter(s => s.holiday.date === '2026-08-17');
        expect(aug17.length).toBeGreaterThan(0);
        const s = aug17[0];
        expect(s.leave_days_required).toBe(0);
        expect(s.total_days_off).toBe(3);
    });

    test('Thu/Fri branches still produce suggestions (regression check)', () => {
        const suggestions = generateSuggestions(2024, 5, 'en');
        // 2024-05-09 is a Thursday (Ascension Day)
        const thu = suggestions.filter(s => s.holiday.date === '2024-05-09');
        expect(thu.length).toBeGreaterThan(0);
    });
});

describe('findHolidayBridges', () => {
    test('bridges a gap of 4 days when only one workday sits between holidays', () => {
        const bridges = findHolidayBridges([
            { date: '2027-01-01' },
            { date: '2027-01-05' }
        ]);
        expect(bridges).toEqual([{
            from: '2027-01-01',
            to: '2027-01-05',
            gapDays: 4,
            bridgeDates: ['2027-01-04'],
            leaveDaysRequired: 1
        }]);
    });

    test('does not bridge when leave cost exceeds 2 workdays', () => {
        const bridges = findHolidayBridges([
            { date: '2027-05-01' },
            { date: '2027-05-06' }
        ]);
        expect(bridges).toEqual([]);
    });
});

describe('generateSuggestions for 2027', () => {
    test('suggests 1 leave day for 5 days off across 2027-01-01 and 2027-01-05', () => {
        const suggestions = generateSuggestions(2027, 5, 'en');
        const bridge = suggestions.find(s =>
            s.holiday.date === '2027-01-01' &&
            s.period.end === '2027-01-05'
        );
        expect(bridge).toBeDefined();
        expect(bridge.suggested_leave_dates).toEqual(['2027-01-04']);
        expect(bridge.leave_days_required).toBe(1);
        expect(bridge.total_days_off).toBe(5);
        expect(bridge.reason).toContain('Monday, January 4, 2027');
    });

    test('bridge reason includes the leave date in Indonesian', () => {
        const suggestions = generateSuggestions(2027, 5, 'id');
        const bridge = suggestions.find(s =>
            s.holiday.date === '2027-01-01' &&
            s.period.end === '2027-01-05'
        );
        expect(bridge.reason).toContain('Senin, 4 Januari 2027');
    });

    test('keeps only the dominating 5-day suggestion for 2027-01-04', () => {
        const suggestions = generateSuggestions(2027, 5, 'en');
        const forJan4 = suggestions.filter(s => s.suggested_leave_dates.includes('2027-01-04'));
        expect(forJan4).toHaveLength(1);
        expect(forJan4[0].total_days_off).toBe(5);
    });
});

describe('overlapping suggestion dedupe', () => {
    test('drops identical duplicate suggestions (2026-05-29 weekend vs bridge)', () => {
        const suggestions = generateSuggestions(2026, 5, 'en');
        const overlaps = suggestions.filter(s => s.suggested_leave_dates.includes('2026-05-29'));
        expect(overlaps).toHaveLength(1);
    });

    test('drops bridge duplicating the Wednesday rule (2024-02-14)', () => {
        const suggestions = generateSuggestions(2024, 5, 'en');
        const overlaps = suggestions.filter(s =>
            s.suggested_leave_dates.includes('2024-02-12') &&
            s.suggested_leave_dates.includes('2024-02-13')
        );
        expect(overlaps).toHaveLength(1);
        expect(overlaps[0].holiday.date).toBe('2024-02-14');
    });
});