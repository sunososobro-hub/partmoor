/* A map on a canvas to be looked around in: one finger or the mouse moves it, two fingers, the wheel or buttons bring it nearer, a tap
 * says where. What is on it the game draws; what its units are is the game's too (tiles, meters). DOM only.
 *
 * view = createMapView(canvas, { x, y, size, least, most, draw, tap, ratio, slop = 8, still = 600 });
 *   x, y        what lies in the middle, in units of the map, right and down
 *   size        pixels of one unit; least, most: no smaller and no bigger. Numbers, or functions of the longer side of the canvas in pixels
 *   draw(context, view)        in pixels of the page, the canvas is as sharp as the screen (at most `ratio`, 2). Once after every change, never by itself
 *   tap({ x, y, px, py })      a short touch or click that did not move (slop: pixels, still: milliseconds): where on the map and on the canvas
 * view.x, view.y, view.size, view.width, view.height
 * view.place(x, y)        [px, py] on the canvas of a place on the map;  view.find(px, py) the other way round, { x, y }
 * view.over(context)      from now on the context has units of the map: for shapes that are kept in them. Between save and restore
 * view.zoom(times, px, py)   what lies under that place of the canvas stays there; left out: the middle
 * view.go(x, y, size)     looks there;  view.fit(points, room = 40)  [{ x, y }, ...] all of them in the picture, `room` pixels from its edge
 * view.ask()              draws again in the next frame: something on it has changed
 * view.stop()             takes its hands off the canvas */

const numberOf = (value, long) => typeof value === 'function' ? value(long) : value;

export function createMapView(canvas, { x = 0, y = 0, size = 1, least = 0, most = Infinity, draw, tap = null, ratio = 2, slop = 8, still = 600 }) {
    const context = canvas.getContext('2d');
    const fingers = new Map();
    let frame = 0;
    /** Where and when the one finger came down that may become a tap */
    let down = null;

    const view = {
        x, y, size: 1, width: 1, height: 1,
        place: (px, py) => [(px - view.x) * view.size + view.width / 2, (py - view.y) * view.size + view.height / 2],
        find: (px, py) => ({ x: view.x + (px - view.width / 2) / view.size, y: view.y + (py - view.height / 2) / view.size }),
        over(on) {
            on.translate(view.width / 2, view.height / 2);
            on.scale(view.size, view.size);
            on.translate(-view.x, -view.y);
        },
        ask() {
            frame = frame || requestAnimationFrame(paint);
        },
        zoom(times, px = view.width / 2, py = view.height / 2) {
            const at = view.find(px, py);
            view.size = limit(view.size * times);
            view.x = at.x - (px - view.width / 2) / view.size;
            view.y = at.y - (py - view.height / 2) / view.size;
            view.ask();
        },
        go(toX, toY, toSize = view.size) {
            view.x = toX;
            view.y = toY;
            view.size = limit(toSize);
            view.ask();
        },
        fit(points, room = 40) {
            measure();
            const [xs, ys] = [points.map(point => point.x), points.map(point => point.y)];
            const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
            // one place alone has no size: nearer than asked it never gets
            view.go((left + right) / 2, (top + bottom) / 2, Math.min(
                view.size, Math.max(1, view.width - room * 2) / (right - left || 1e-9), Math.max(1, view.height - room * 2) / (bottom - top || 1e-9)
            ));
        },
        stop() {
            cancelAnimationFrame(frame);
            // nothing is drawn any more, whoever asks
            frame = -1;
            listeners.forEach(([name, does]) => canvas.removeEventListener(name, does));
            window.removeEventListener('resize', view.ask);
        }
    };

    function measure() {
        view.width = canvas.clientWidth || 1;
        view.height = canvas.clientHeight || 1;
    }

    function limit(wanted) {
        const long = Math.max(view.width, view.height);
        return Math.max(numberOf(least, long), Math.min(numberOf(most, long), wanted));
    }

    function paint() {
        frame = 0;
        measure();
        const sharp = Math.min(ratio, window.devicePixelRatio || 1);
        const [width, height] = [Math.round(view.width * sharp), Math.round(view.height * sharp)];
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        context.setTransform(sharp, 0, 0, sharp, 0, 0);
        context.clearRect(0, 0, view.width, view.height);
        draw(context, view);
    }

    /** On the canvas. Of a page that is drawn turned (`sideways`) the events say where it is on the turned one already */
    const spot = (e) => {
        const box = canvas.getBoundingClientRect();
        return [e.clientX - box.left, e.clientY - box.top];
    };

    const listeners = [
        ['pointerdown', e => {
            canvas.setPointerCapture?.(e.pointerId);
            const at = spot(e);
            fingers.set(e.pointerId, at);
            down = fingers.size === 1 ? { at, time: e.timeStamp } : null;
        }],
        ['pointermove', e => {
            const last = fingers.get(e.pointerId);
            if (!last) {
                return;
            }
            const now = spot(e);
            if (down && Math.hypot(now[0] - down.at[0], now[1] - down.at[1]) <= slop) {
                // a finger never lies quite still: until it has moved on, the map does not either
                return;
            }
            down = null;
            const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
            fingers.set(e.pointerId, now);
            // two fingers each bring half of the way
            view.x -= (now[0] - last[0]) / view.size / fingers.size;
            view.y -= (now[1] - last[1]) / view.size / fingers.size;
            if (other) {
                const before = Math.hypot(last[0] - other[0], last[1] - other[1]);
                const after = Math.hypot(now[0] - other[0], now[1] - other[1]);
                if (before > 10 && after > 10) {
                    view.zoom(after / before, (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
                }
            }
            view.ask();
        }],
        ['pointerup', e => {
            const [px, py] = spot(e);
            if (down && fingers.has(e.pointerId) && e.timeStamp - down.time < still) {
                tap?.({ ...view.find(px, py), px, py });
            }
            fingers.delete(e.pointerId);
            down = null;
        }],
        ['pointercancel', e => {
            fingers.delete(e.pointerId);
            down = null;
        }],
        ['wheel', e => {
            e.preventDefault();
            view.zoom(Math.exp(-e.deltaY * 0.0015), ...spot(e));
        }, { passive: false }]
    ];

    // or the page scrolls and zooms under the fingers
    canvas.style.touchAction = 'none';
    listeners.forEach(([name, does, how]) => canvas.addEventListener(name, does, how));
    window.addEventListener('resize', view.ask);
    measure();
    view.size = limit(size);
    view.ask();

    return view;
}
