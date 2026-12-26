// 작품 상세 화면의 조명 무대, 제작 단계 슬라이더, 제원표와 유튜브 주소 해석

export function youtubeId(url = '') {
    return url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/)?.[1] || '';
}

// "이름: 값"을 한 줄에 하나씩 적은 글을 [이름, 값] 목록으로 바꾼다
export function parseSpecs(text = '') {
    return text.split('\n').map(line => line.match(/^\s*([^:：]+?)\s*[:：]\s*(.+?)\s*$/)?.slice(1)).filter(Boolean);
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- 조명: 카메라 기준 노멀 이미지 1장으로 계산 ----------
const MAX_TEXTURE = 2048; // 휴대폰 GPU에서도 안전한 크기
const IDLE_MS = 3500;
const SAMPLE_SIDE = 256; // 저장 방식을 판별할 때 쓰는 축소판 크기

// Marmoset은 노멀을 sRGB로 밝혀서 저장한다. 노멀의 길이는 1이어야 하므로, 되돌렸을 때 1에 더 가까우면 밝혀진 이미지다
export function isBrightened(rgba) {
    const decode = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    let asIs = 0, decoded = 0;
    for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i + 3] < 255) continue;
        const rgb = [rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255];
        const error = read => Math.abs(Math.hypot(...rgb.map(c => read(c) * 2 - 1)) - 1);
        asIs += error(c => c);
        decoded += error(decode);
    }
    return decoded < asIs;
}

const FRAGMENT = `precision highp float;
    uniform vec2 res, light, center; uniform float size, texel, brightened; uniform sampler2D map;
    vec4 tex(vec2 uv) { return (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) ? vec4(.5, .5, 1., 0.) : texture2D(map, uv); }
    vec3 nrm(vec4 t) {
        vec3 c = t.rgb / max(t.a, .001);
        if (brightened > .5) c = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
        return normalize(c * 2. - 1.);
    }
    void main() {
        vec2 p = (gl_FragCoord.xy - center) / size;   // 모델 크기 기준 좌표
        vec2 uv = p + .5;
        vec3 lamp = vec3(.80, .91, 1.), cool = vec3(.02, .50, 1.);   // 흰 조명과 사이트의 파란색

        // 뒷벽에 번지는 빛
        float dw = length(p - light);
        vec3 col = vec3(.0024, .0024, .0033) + vec3(.10, .42, 1.) * (.035 * exp(-dw * dw * 5.5) + .008 * exp(-dw * 1.6)) + cool * .003 * smoothstep(1.2, 0., length(p));

        vec4 t = tex(uv);
        if (t.a > .01) {
            vec3 n = nrm(t);
            vec3 L = vec3(light - p, .34); float d2 = dot(L, L); L /= sqrt(d2);
            float fall = 1. / (.42 + d2 * 2.6);
            // 이웃 노멀의 변화로 홈은 어둡게, 모서리는 밝게
            vec3 r = nrm(tex(uv + vec2(texel, 0.))), l = nrm(tex(uv - vec2(texel, 0.)));
            vec3 u = nrm(tex(uv + vec2(0., texel))), b = nrm(tex(uv - vec2(0., texel)));
            float curve = clamp((r.x - l.x + u.y - b.y) * .55, -1., 1.);
            float cavity = 1. + (curve > 0. ? curve * .35 : curve * .75);
            float diff = max(0., (dot(n, L) + .06) / 1.06);
            vec3 h = normalize(L + vec3(0., 0., 1.));
            float spec = pow(max(dot(n, h), 0.), 38.) * .38 + pow(max(dot(n, h), 0.), 9.) * .1;
            float edge = pow(1. - clamp(n.z, 0., 1.), 3.);
            vec3 clay = vec3(.52, .54, .58);
            vec3 c = clay * lamp * diff * fall * 2.1 * cavity + lamp * spec * fall * 1.5;
            c += clay * cool * (.022 + .035 * max(n.y, 0.)) * cavity + cool * edge * .13;
            col = mix(col, c, t.a);
        }
        col += lamp * (.55 * smoothstep(.02, .004, dw) + .10 * exp(-dw * 13.));   // 전구
        col = col / (1. + col * .35);
        col = pow(col, vec3(1. / 2.2));
        col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;   // 띠 현상 방지
        gl_FragColor = vec4(col, 1.);
    }`;

function createProgram(gl) {
    const program = gl.createProgram();
    [[gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }'], [gl.FRAGMENT_SHADER, FRAGMENT]].forEach(([type, source]) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    });
    gl.bindAttribLocation(program, 0, 'a');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'Shader link failed');
    gl.useProgram(program);
    return program;
}

function createLight(stage, canvas) {
    const gl = canvas.getContext('webgl', { alpha: false });
    if (!gl) throw new Error('WebGL is not available');
    const program = createProgram(gl);
    const uniform = name => gl.getUniformLocation(program, name);
    const uRes = uniform('res'), uLight = uniform('light'), uCenter = uniform('center'), uSize = uniform('size'), uTexel = uniform('texel'), uBrightened = uniform('brightened');

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]].forEach(([key, value]) => gl.texParameteri(gl.TEXTURE_2D, key, value));

    const light = { x: -.35, y: .3 }, target = { ...light };
    let size = 1, cx = 0, cy = 0, visible = false, ready = false, running = false, lastMove = -Infinity;

    const frame = now => {
        running = visible && ready;
        if (!running) return;
        const idle = now - lastMove > IDLE_MS;
        if (idle && !reducedMotion()) {
            const t = now / 2600;
            target.x = Math.cos(t) * .5;
            target.y = .12 + Math.sin(t * 1.3) * .3;
        }
        const follow = idle ? .025 : .14;
        light.x += (target.x - light.x) * follow;
        light.y += (target.y - light.y) * follow;
        gl.uniform2f(uLight, light.x, light.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        requestAnimationFrame(frame);
    };
    const start = () => {
        if (running || !visible || !ready) return;
        running = true;
        requestAnimationFrame(frame);
    };

    new ResizeObserver(() => {
        const w = stage.clientWidth, h = stage.clientHeight, dpr = Math.min(devicePixelRatio, 2), wide = w > 900;
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        gl.viewport(0, 0, canvas.width, canvas.height);
        size = wide ? Math.min(h * 1.02, w * .66) : Math.min(w, h * .66);
        cx = wide ? w * .62 : w * .5;
        cy = wide ? h * .5 : h * .42;
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform2f(uCenter, cx * dpr, (h - cy) * dpr);
        gl.uniform1f(uSize, size * dpr);
    }).observe(stage);
    new IntersectionObserver(entries => { visible = entries.at(-1).isIntersecting; start(); }).observe(stage);

    stage.addEventListener('pointermove', e => {
        const rect = stage.getBoundingClientRect();
        target.x = (e.clientX - rect.left - cx) / size;
        target.y = -(e.clientY - rect.top - cy) / size;
        lastMove = performance.now();
        stage.classList.add('touched');
    });

    return {
        stop() { ready = false; },
        show(img) {
            // 가로세로 비율이 달라도 찌그러지지 않게 투명한 정사각형 가운데에 그린다
            const longest = Math.max(img.naturalWidth, img.naturalHeight), side = Math.min(MAX_TEXTURE, longest), scale = side / longest;
            const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
            const square = document.createElement('canvas');
            square.width = square.height = side;
            square.getContext('2d').drawImage(img, (side - w) / 2, (side - h) / 2, w, h);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, square);
            gl.uniform1f(uTexel, 1.5 / side);

            const sample = document.createElement('canvas');
            sample.width = sample.height = SAMPLE_SIDE;
            const context = sample.getContext('2d');
            context.drawImage(square, 0, 0, SAMPLE_SIDE, SAMPLE_SIDE);
            gl.uniform1f(uBrightened, isBrightened(context.getImageData(0, 0, SAMPLE_SIDE, SAMPLE_SIDE).data) ? 1 : 0);
            ready = true;
            start();
        }
    };
}

let light = null;
let lightUrl = '';

// 주소가 없거나 이미지, WebGL을 쓸 수 없으면 조명 없는 일반 제목 화면이 된다
export function setLight(url = '') {
    if (url === lightUrl) return;
    lightUrl = url;
    light?.stop();
    const stage = document.getElementById('pv-stage');
    stage.classList.toggle('lit', !!url);
    stage.classList.remove('touched');
    if (!url) return;

    const giveUp = reason => {
        console.error('Light stage failed', reason);
        if (url === lightUrl) stage.classList.remove('lit');
    };
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => giveUp(url);
    img.onload = () => {
        if (url !== lightUrl) return;
        try {
            const canvas = document.getElementById('pv-light');
            if (!light) canvas.addEventListener('webglcontextlost', () => stage.classList.remove('lit'));
            light ??= createLight(stage, canvas);
            light.show(img);
        } catch (err) {
            giveUp(err);
        }
    };
    img.src = url;
}

// ---------- 제작 단계 슬라이더 ----------
let stagesKey = '';

// stages: [{ url, en, ko }], 비교할 이미지가 2장 이상일 때만 표시
export function setStages(stages) {
    const key = JSON.stringify(stages);
    if (key === stagesKey) return;
    stagesKey = key;
    document.getElementById('pv-stages').classList.toggle('hidden', stages.length < 2);
    if (stages.length < 2) return;

    const box = document.getElementById('pv-compare'), edge = document.getElementById('pv-edge'), range = document.getElementById('pv-range');
    const [tagLeft, tagRight] = box.querySelectorAll('.tag');
    const last = stages.length - 1;
    const label = ({ en, ko }) => `<span class="en">${en}</span><span class="ko">${ko}</span>`;

    box.querySelectorAll('img').forEach(img => img.remove());
    const images = stages.map(({ url, en }) => {
        const img = new Image();
        img.src = url;
        img.alt = en;
        img.draggable = false;
        edge.before(img);
        return img;
    });
    const buttons = stages.map((stage, i) => {
        const button = document.createElement('button');
        button.innerHTML = label(stage);
        button.onclick = () => glide(i);
        return button;
    });
    document.getElementById('pv-stage-names').replaceChildren(...buttons);
    range.max = last;

    let position = 0, animation = 0, dragFrom = null;
    const show = next => {
        position = Math.min(last, Math.max(0, next));
        const i = Math.min(last - 1, Math.floor(position)), x = (position - i) * 100, nearest = Math.round(position);
        images.forEach((img, k) => {
            img.style.visibility = k === i || k === i + 1 ? 'visible' : 'hidden';
            img.style.clipPath = k === i ? `inset(0 0 0 ${x}%)` : `inset(0 ${100 - x}% 0 0)`; // 경계선 왼쪽이 다음 단계
        });
        edge.style.left = `${x}%`;
        edge.style.opacity = x < .5 || x > 99.5 ? 0 : 1;
        tagLeft.innerHTML = label(stages[i + 1]);
        tagRight.innerHTML = label(stages[i]);
        tagLeft.style.opacity = x > 20 ? 1 : 0;
        tagRight.style.opacity = x < 80 ? 1 : 0;
        range.value = position;
        range.setAttribute('aria-valuetext', stages[nearest][window.isKorean ? 'ko' : 'en']);
        buttons.forEach((button, k) => button.setAttribute('aria-pressed', k === nearest));
    };
    const glide = to => {
        cancelAnimationFrame(animation);
        const step = () => {
            const rest = to - position;
            if (reducedMotion() || Math.abs(rest) < .004) return show(to);
            show(position + rest * .12);
            animation = requestAnimationFrame(step);
        };
        step();
    };
    const drag = e => {
        const rect = box.getBoundingClientRect();
        show(dragFrom + Math.min(.9999, Math.max(0, (e.clientX - rect.left) / rect.width)));
    };
    range.oninput = () => { cancelAnimationFrame(animation); show(+range.value); };
    box.onpointerdown = e => {
        cancelAnimationFrame(animation);
        dragFrom = Math.min(last - 1, Math.floor(position));
        box.setPointerCapture(e.pointerId);
        drag(e);
    };
    box.onpointermove = e => { if (dragFrom !== null) drag(e); };
    box.onpointerup = box.onpointercancel = () => { dragFrom = null; };
    show(.5);
}
