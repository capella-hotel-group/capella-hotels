import { whenNear } from './when-near';

describe('whenNear', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'IntersectionObserver');
  });

  it('waits for the block to approach the viewport', () => {
    const observe = jest.fn();
    const disconnect = jest.fn();
    const observer = jest.fn().mockReturnValue({ observe, disconnect });
    window.IntersectionObserver = observer;
    const block = document.createElement('div');
    document.body.append(block);
    const callback = jest.fn();

    whenNear(block, callback);
    expect(observe).toHaveBeenCalledWith(block);
    observer.mock.calls[0][0]([{ isIntersecting: false }]);
    expect(callback).not.toHaveBeenCalled();
    observer.mock.calls[0][0]([{ isIntersecting: true }]);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('runs at once for a block in a parsed document that has no viewport', () => {
    const observer = jest.fn();
    window.IntersectionObserver = observer;
    const parsed = new DOMParser().parseFromString('<main><div></div></main>', 'text/html');
    const block = parsed.querySelector('div') as HTMLElement;
    const callback = jest.fn();

    whenNear(block, callback);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(observer).not.toHaveBeenCalled();
  });
});
