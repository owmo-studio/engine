import {Clock} from '../src/core/clock';

describe('Clock', () => {
    let clock: Clock;
    let now: number;

    beforeEach(() => {
        now = 1000;
        jest.spyOn(Clock, 'now').mockImplementation(() => now);
        clock = new Clock();
    });

    afterEach(() => {
        clock.destroy();
        jest.restoreAllMocks();
    });

    test('an inactive clock keeps its initial elapsed time across ticks', () => {
        expect(clock).toMatchObject({isActive: false, elapsed: 0, delta: 0});
        clock.setInitialElapsedTime(500);
        now += 25;
        clock.tick();
        expect(clock).toMatchObject({isActive: false, elapsed: 500, delta: 0});
    });

    test('ticks accumulate elapsed time and report the most recent interval', () => {
        clock.start();
        expect(clock).toMatchObject({isActive: true, elapsed: 0, delta: 0});
        now += 25;
        clock.tick();
        expect(clock).toMatchObject({elapsed: 25, delta: 25});
        now += 10;
        clock.tick();
        expect(clock).toMatchObject({elapsed: 35, delta: 10});
    });

    test('stopping freezes elapsed time and restarting excludes time spent stopped', () => {
        clock.start();
        now += 25;
        clock.tick();
        clock.stop();
        now += 100;
        clock.tick();
        expect(clock).toMatchObject({isActive: false, elapsed: 25, delta: 0});
        clock.start();
        now += 10;
        clock.tick();
        expect(clock).toMatchObject({isActive: true, elapsed: 35, delta: 10});
    });

    test('only a fresh or reset clock accepts an initial elapsed time', () => {
        clock.setInitialElapsedTime(100);
        clock.start();
        expect(() => clock.setInitialElapsedTime(200)).toThrow(/reset/);
        now += 10;
        clock.tick();
        clock.stop();
        expect(() => clock.setInitialElapsedTime(200)).toThrow(/reset/);
        clock.reset();
        expect(clock).toMatchObject({isActive: false, elapsed: 0, delta: 0});
        clock.setInitialElapsedTime(200);
        expect(clock.elapsed).toBe(200);
    });
});
