import {InputsHandler} from '/engine.mjs';

const element = id => document.getElementById(id);
const canvas = element('surface');
const context = canvas.getContext('2d');
const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerenter', 'pointerleave', 'click', 'dblclick'];
const colors = ['#c0fa79', '#84ccff', '#ff999b', '#ffcd7c', '#bca6ff', '#68e5d6', '#ee9fe2', '#fbaf89', '#a8aefa', '#84e993'];
const traces = new Map();
const contacts = new Set();
const intervalMs = 500;
const guides = {
    live: element('guide').textContent,
    slow: 'Draw a quick circle. Input runs every 500 ms, but the browser can keep collecting events between ticks.',
    block: 'Hold and draw a circle. Each frame freezes this tab for 500 ms while pressed. Release to stop.',
    manual: 'Input is paused. Tap several times, then press Step. Pending should return to zero.',
};
const comparing = () => rate === 'slow' || rate === 'block';
let stroke;
let expected = [];
let received = [];
let history = [];
let lastBatch = 0;
let browserCount = 0;
let engineCount = 0;
let peak = 0;
let errors = 0;
let rate = 'live';
let lastTick = 0;

const color = id => colors[id % colors.length];
const position = p => Math.round(p.x) + ', ' + Math.round(p.y);
const isClick = type => type === 'click' || type === 'dblclick';

function resize() {
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * devicePixelRatio);
    canvas.height = Math.round(rect.height * devicePixelRatio);
    element('dimensions').textContent = canvas.width + ' × ' + canvas.height;
}
resize();
new ResizeObserver(resize).observe(canvas);

if (!window.PointerEvent?.prototype.getCoalescedEvents) {
    element('groupedNote').textContent = 'This page cannot access grouped samples. A dash means unknown, not zero.';
}

function measureStroke(event, rect, sample) {
    const {type, pointerId, timeStamp} = event;
    if (type === 'pointerdown') {
        if (contacts.size === 0) {
            stroke = {moves: 0, maxGap: 0, grouped: null, times: new Map()};
            sample.first = true;
        }
        stroke?.times.set(pointerId, timeStamp);
        return;
    }
    if (!stroke?.times.has(pointerId) || !contacts.has(pointerId)) return;
    if (type !== 'pointermove' && type !== 'pointerup') return;
    stroke.maxGap = Math.max(stroke.maxGap, timeStamp - stroke.times.get(pointerId));
    stroke.times.set(pointerId, timeStamp);
    if (type !== 'pointermove') return;
    stroke.moves++;
    const points = event.getCoalescedEvents?.();
    if (!points?.length) return;
    // The final sample is already represented by the dispatched pointermove.
    stroke.grouped = (stroke.grouped ?? 0) + points.length - 1;
    sample.extra = points.slice(0, -1).map(point => ({u: (point.clientX - rect.left) / rect.width, v: (point.clientY - rect.top) / rect.height}));
}

function showStroke() {
    if (!stroke) return;
    const [moves, gap, grouped] = element(rate).querySelectorAll('td');
    moves.textContent = stroke.moves;
    gap.textContent = Math.round(stroke.maxGap) + ' ms';
    grouped.textContent = stroke.grouped ?? '—';
}

function observe(event) {
    const {type, pointerId: id} = event;
    if (isClick(type)) expected.push({type});
    else {
        const rect = canvas.getBoundingClientRect();
        const sample = {type, id, x: ((event.clientX - rect.left) * canvas.width) / rect.width, y: ((event.clientY - rect.top) * canvas.height) / rect.height};
        if (comparing()) measureStroke(event, rect, sample);
        if (type === 'pointerdown') contacts.add(id);
        if (type === 'pointerup' || type === 'pointercancel') contacts.delete(id);
        expected.push(sample);
    }
    browserCount++;
    updateCounters();
}

for (const type of types) canvas.addEventListener(type, observe);
for (const type of ['pointermove', 'pointerup', 'pointercancel']) {
    window.addEventListener(
        type,
        event => {
            if (event.target !== canvas && contacts.has(event.pointerId)) observe(event);
        },
        true,
    );
}

function cancel(id) {
    if (contacts.delete(id)) expected.push({type: 'pointercancel', id, synthetic: true});
}
canvas.addEventListener('lostpointercapture', event => cancel(event.pointerId));
window.addEventListener('blur', () => contacts.forEach(cancel));
document.addEventListener('visibilitychange', () => {
    if (document.hidden) contacts.forEach(cancel);
});

const inputs = new InputsHandler({target: canvas});
for (const type of types) {
    inputs.bind({
        input: type,
        command: {
            execute(pointer) {
                received.push({type, pointer});
            },
        },
    });
}

function updateCounters() {
    const pending = browserCount - engineCount;
    const status = element('status');
    const state = errors ? 'error' : pending ? 'pending' : 'ready';
    status.dataset.state = state;
    status.textContent = errors ? 'Mismatch detected' : pending ? 'Events queued' : browserCount ? 'All events matched' : 'Ready for input';
    element('native').textContent = browserCount;
    element('delivered').textContent = engineCount;
    element('pending').textContent = Math.max(pending, 0);
    element('peak').textContent = peak;
    element('errors').textContent = errors;
    element('errors').toggleAttribute('data-ok', errors === 0);
}

function matches(raw, delivered) {
    if (!raw || !delivered || raw.type !== delivered.type) return false;
    if (isClick(raw.type)) return true;
    const pointer = delivered.pointer;
    return pointer?.id === raw.id && (raw.synthetic || (Math.abs(pointer.x - raw.x) < 0.001 && Math.abs(pointer.y - raw.y) < 0.001));
}

function tick(time) {
    lastTick = time;
    inputs.update();
    inputs.lateUpdate();
    if (expected.length || received.length) {
        lastBatch++;
        peak = Math.max(peak, received.length);
        for (let i = 0; i < Math.max(expected.length, received.length); i++) {
            const raw = expected[i];
            const delivery = received[i];
            const valid = matches(raw, delivery);
            if (!valid) errors++;
            if (delivery && !raw?.synthetic) engineCount++;
            const type = delivery?.type ?? raw.type;
            const pointer = delivery?.pointer;
            history.push({type, pointer, batch: lastBatch, valid});
            if (raw?.first) traces.clear();
            if (pointer && (pointer.isDown || type === 'pointerup')) {
                if (type === 'pointerdown' || !traces.has(pointer.id)) traces.set(pointer.id, []);
                const trail = traces.get(pointer.id);
                trail.push({...pointer, time, extra: raw?.extra});
                if (trail.length > (comparing() ? 1200 : 240)) trail.shift();
            }
        }
        history = history.slice(-500);
        expected = [];
        received = [];
        updateCounters();
        showLog();
        showStroke();
    }
    showContacts();
}

function span(text, tint) {
    const node = document.createElement('span');
    node.textContent = text;
    if (tint) node.style.color = tint;
    return node;
}

function showLog() {
    const log = element('log');
    const recent = history
        .filter(row => !row.valid || element('moves').checked || row.type !== 'pointermove')
        .slice(-7)
        .reverse();
    log.replaceChildren();
    if (!recent.length) {
        log.textContent = 'No events to show.';
        return;
    }
    for (const {type, pointer, batch, valid} of recent) {
        const row = document.createElement('li');
        row.append(
            span('B' + batch),
            span(valid ? type.replace('pointer', '') : 'mismatch', valid ? '' : '#ff958c'),
            span(pointer ? '#' + pointer.id : '', pointer ? color(pointer.id) : ''),
            span(pointer ? position(pointer) : '—'),
        );
        log.append(row);
    }
}
let previousState;
function showContacts() {
    const points = inputs.pointers;
    const snapshot = JSON.stringify(points);
    if (snapshot === previousState) return;
    previousState = snapshot;
    const primary = inputs.pointer;
    element('count').textContent = points.filter(p => p.isDown).length + ' down';
    element('position').textContent = primary
        ? '#' + primary.id + '   X,Y  ' + position(primary) + '   UV  ' + primary.u.toFixed(2) + ', ' + primary.v.toFixed(2)
        : 'No primary pointer';
    const list = element('contacts');
    list.replaceChildren();
    if (!points.length) {
        const message = document.createElement('p');
        message.textContent = 'Waiting for a pointer.';
        list.append(message);
    }
    for (const p of points) {
        const item = document.createElement('div');
        item.className = 'contact';
        const detail = document.createElement('small');
        detail.textContent = 'Δ ' + position({x: p.deltaX, y: p.deltaY}) + '   ·   pressure ' + p.pressure.toFixed(2) + (p.isInside ? '' : '   ·   outside');
        item.append(span('#' + p.id + ' ' + p.pointerType + ' · ' + (p.isDown ? 'down' : 'hover'), color(p.id)), span(position(p)), detail);
        list.append(item);
    }
}

function draw(time) {
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const ctx = context;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [id, trail] of traces) {
        const age = time - trail.at(-1).time;
        if (!comparing() && age > 2400) {
            traces.delete(id);
            continue;
        }
        ctx.globalAlpha = comparing() ? 0.4 : Math.min(1, (2400 - age) / 1200);
        ctx.strokeStyle = color(id);
        ctx.lineWidth = 3 * ratio;
        ctx.beginPath();
        for (const p of trail) ctx.lineTo(p.u * canvas.width, p.v * canvas.height);
        ctx.stroke();
        const last = trail.at(-1);
        if (comparing()) {
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#f5cf83';
            for (const point of trail) {
                if (!point.extra) continue;
                for (const {u, v} of point.extra) ctx.fillRect(u * canvas.width - 1.5 * ratio, v * canvas.height - 1.5 * ratio, 3 * ratio, 3 * ratio);
            }
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            for (const point of trail) {
                const x = point.u * canvas.width;
                const y = point.v * canvas.height;
                ctx.moveTo(x + 3 * ratio, y);
                ctx.arc(x, y, 3 * ratio, 0, Math.PI * 2);
            }
            ctx.fill();
        } else if (!last.isDown) {
            ctx.beginPath();
            ctx.arc(last.u * canvas.width, last.v * canvas.height, (6 + Math.min(age / 20, 18)) * ratio, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
    ctx.globalAlpha = 1;
    for (const p of inputs.pointers) {
        ctx.strokeStyle = ctx.fillStyle = color(p.id);
        const radius = (p.isDown ? 20 + 16 * p.pressure : 10) * ratio;
        ctx.lineWidth = 2 * ratio;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4 * ratio, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold ' + 13 * ratio + 'px monospace';
        ctx.fillText('#' + p.id, p.x + radius + 5 * ratio, p.y - 10 * ratio);
    }
    element('hint').hidden = inputs.pointers.length > 0 || traces.size > 0;
}

function blockMainThread() {
    const start = performance.now();
    // Deliberately occupy the UI thread, rather than delaying the next input tick.
    while (performance.now() - start < intervalMs) {}
    element('blockTime').textContent = 'Last block: ' + Math.round(performance.now() - start) + ' ms';
}

function frame(time) {
    if (rate === 'live' || rate === 'block' || (rate === 'slow' && time - lastTick >= intervalMs)) tick(time);
    draw(time);
    if (rate === 'block' && contacts.size && !document.hidden) blockMainThread();
    requestAnimationFrame(frame);
}
for (const button of document.querySelectorAll('[data-rate]')) {
    button.addEventListener('click', () => {
        if (button.dataset.rate === rate) return;
        if (comparing()) tick(performance.now());
        const wasComparing = comparing();
        rate = button.dataset.rate;
        if (wasComparing || comparing()) traces.clear();
        stroke = undefined;
        for (const mode of document.querySelectorAll('[data-rate]')) mode.setAttribute('aria-pressed', String(mode === button));
        element('step').disabled = rate !== 'manual';
        element('guide').textContent = guides[rate];
        element('comparison').hidden = !comparing();
        for (const row of document.querySelectorAll('#comparison tbody tr')) row.classList.toggle('current', row.id === rate);
    });
}
element('reset').addEventListener('click', () => {
    tick(performance.now());
    browserCount = engineCount = errors = peak = lastBatch = 0;
    history = [];
    traces.clear();
    stroke = undefined;
    element('blockTime').textContent = '';
    for (const cell of document.querySelectorAll('#comparison td')) cell.textContent = '—';
    updateCounters();
    showLog();
});
element('moves').addEventListener('change', showLog);
element('step').addEventListener('click', () => tick(performance.now()));
updateCounters();
showLog();
requestAnimationFrame(frame);
