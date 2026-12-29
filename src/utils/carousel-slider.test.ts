import { createSlider } from './carousel-slider';

describe('carousel slider', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    window.matchMedia = jest.fn().mockReturnValue({ matches: false });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('carries a slide in flight along when the track is shifted, landing on the moved target', () => {
    const track = document.createElement('div');
    Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 5000 });
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 500 });
    document.body.append(track);
    const slider = createSlider(track, () => [0, 400, 800, 1200]);

    slider.slideTo(400);
    jest.advanceTimersByTime(300);
    const before = slider.position();
    slider.shift(1200);
    expect(slider.position()).toBe(before + 1200);
    expect(slider.sliding()).toBe(true);

    jest.advanceTimersByTime(800);
    expect(slider.position()).toBe(1600);
    expect(track.style.scrollSnapType).toBe('');
  });

  it('starts gently and takes the requested duration', () => {
    const track = document.createElement('div');
    Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 5000 });
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 500 });
    document.body.append(track);
    const slider = createSlider(track, () => [0, 400]);

    slider.slideTo(400, undefined, 1000);
    jest.advanceTimersByTime(80);
    // ease-in-out: well under the linear 8% of the distance after 8% of the time
    expect(slider.position()).toBeLessThan(400 * 0.04);

    jest.advanceTimersByTime(800);
    expect(slider.sliding()).toBe(true);
    jest.advanceTimersByTime(200);
    expect(slider.position()).toBe(400);
    expect(slider.sliding()).toBe(false);
  });

  it('slides for the per-slider duration when one is configured', () => {
    const track = document.createElement('div');
    Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 5000 });
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 500 });
    document.body.append(track);
    const slider = createSlider(track, () => [0, 400], { ease: [0.45, 0, 0.25, 1], slideMs: 1200 });

    slider.slideTo(400);
    jest.advanceTimersByTime(1000);
    expect(slider.sliding()).toBe(true);
    jest.advanceTimersByTime(300);
    expect(slider.position()).toBe(400);
    expect(slider.sliding()).toBe(false);
  });

  it('slides for the per-slider duration when one is configured', () => {
    const track = document.createElement('div');
    Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 5000 });
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 500 });
    document.body.append(track);
    const slider = createSlider(track, () => [0, 400], { ease: [0.45, 0, 0.25, 1], slideMs: 1200 });

    slider.slideTo(400);
    jest.advanceTimersByTime(1000);
    expect(slider.sliding()).toBe(true);
    jest.advanceTimersByTime(300);
    expect(slider.position()).toBe(400);
    expect(slider.sliding()).toBe(false);
  });
});
