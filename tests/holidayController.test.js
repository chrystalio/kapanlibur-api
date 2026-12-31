const { getSuggestionsController } = require('../src/controllers/holidayController');

const callController = (query, language = 'en') => {
    const req = { query, language };
    let statusCode = 200;
    let body;
    const res = {
        status(code) {
            statusCode = code;
            return res;
        },
        json(payload) {
            body = payload;
            return res;
        }
    };
    getSuggestionsController(req, res);
    return { statusCode, body };
};

describe('getSuggestionsController', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    test('rolls over to next year when the current year has no upcoming suggestions', () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-12-31T10:00:00Z'));

        const { statusCode, body } = callController({});

        expect(statusCode).toBe(200);
        expect(body.data.year).toBe(2027);
        expect(body.data.suggestions.length).toBeGreaterThan(0);
        expect(body.data.suggestions.every(s => s.period.end >= '2026-12-31')).toBe(true);
        expect(body.data.suggestions.some(s => s.period.start === '2027-01-01' && s.period.end === '2027-01-05')).toBe(true);
    });

    test('keeps the current year mid-year and drops past periods', () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-08-01T10:00:00Z'));

        const { body } = callController({});

        expect(body.data.year).toBe(2026);
        expect(body.data.suggestions.length).toBeGreaterThan(0);
        expect(body.data.suggestions.every(s => s.period.end >= '2026-08-01')).toBe(true);
        expect(body.data.suggestions.some(s => s.holiday.date === '2026-08-17')).toBe(true);
    });

    test('respects an explicit year and filters out past periods', () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-12-31T10:00:00Z'));

        const { body } = callController({ year: '2026' });

        expect(body.data.year).toBe(2026);
        expect(body.data.suggestions).toEqual([]);
    });
});
