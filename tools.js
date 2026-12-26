// 사용 툴 태양계: 목록에 있는 아이콘을 입체로 만들어 첫 번째 툴은 가운데에, 나머지는 그 둘레의 궤도에 띄운다.
// 3D를 쓸 수 없으면 원래 아이콘 목록이 그대로 남는다.
import { reducedMotion } from './stage.js';

const stage = document.getElementById('tools');
const items = [...stage.querySelectorAll('li')];

const CAMERA = 1600, PITCH = .42;       // 카메라 거리(px)와 내려다보는 각도
const TURN = Math.PI * 2, ORBIT_MS = 80000; // 한 바퀴 도는 시간. 모두 같아야 로고끼리 겹치지 않는다
const INNER = .52;                      // 가장 바깥 궤도를 1로 봤을 때 가장 안쪽 궤도의 크기
const LABEL_GAP = 10, LABEL_HEIGHT = 26;

// 아이콘 그림의 면마다 두께를 준다. 나중에 그려진 면(글자 등)일수록 조금 더 튀어나온다
async function createLogo(T, SVGLoader, name, envMap) {
    const { body, width, height } = await customElements.get('iconify-icon').loadIcon(name);
    const { paths } = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`);
    const unit = Math.max(width, height), bevel = unit * .012;
    const extrude = (shapes, depth) => new T.ExtrudeGeometry(shapes, { depth, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3 }).translate(0, 0, -depth / 2);
    const paint = options => new T.MeshStandardMaterial({ roughness: .55, metalness: 0, envMap, envMapIntensity: .4, ...options });
    const model = new T.Group();
    paths.forEach((path, i) => {
        const fill = SVGLoader.createFillMaterial(path);
        if (!fill) return;
        const color = path.userData.style.fill === '#000' ? '#e4e4ea' : fill.color; // 색이 없는 아이콘은 밝은 회색
        model.add(new T.Mesh(extrude(path.toShapes(), unit * (.2 + i * .012)), paint({ color, map: fill.map })));
    });
    // 한가운데가 원점, 큰 변의 길이가 1이 되게 맞춘다 (SVG는 아래쪽이 +y)
    const box = new T.Box3().setFromObject(model), size = box.getSize(new T.Vector3()), center = box.getCenter(new T.Vector3());
    const scale = 1 / Math.max(size.x, size.y);
    model.scale.set(scale, -scale, scale);
    model.position.set(-center.x * scale, center.y * scale, -center.z * scale);
    return new T.Group().add(model);
}

// 가운데가 밝고 가장자리로 갈수록 사라지는 점. 별, 성운, 가운데 빛에 함께 쓴다
function createGlow(T) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d'), gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    [[0, 1], [.2, .55], [.5, .16], [1, 0]].forEach(([stop, alpha]) => gradient.addColorStop(stop, `rgba(255, 255, 255, ${alpha})`));
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(canvas);
}

function createSky(T, glow) {
    const sky = new T.Group();
    const light = options => ({ map: glow, transparent: true, depthWrite: false, blending: T.AdditiveBlending, ...options });
    [[2, 420], [4.5, 110], [11, 26]].forEach(([size, count]) => {
        const points = Array.from({ length: count }, () => [(Math.random() - .5) * 3600, (Math.random() - .5) * 1500, -700 - Math.random() * 500]).flat();
        const geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3));
        sky.add(new T.Points(geometry, new T.PointsMaterial(light({ size: size * 2, sizeAttenuation: false, color: size > 4 ? '#9fdcff' : '#dfe9ff' }))));
    });
    [[-700, 120, 1500, '#1257a8', .34], [620, 260, 1700, '#2b3fa0', .3], [260, -330, 1300, '#0e6fb0', .22]].forEach(([x, y, size, color, opacity]) => {
        const cloud = new T.Sprite(new T.SpriteMaterial(light({ color, opacity })));
        cloud.position.set(x, y, -1200);
        cloud.scale.set(size, size * .6, 1);
        sky.add(cloud);
    });
    return sky;
}

async function createSystem() {
    const [T, { SVGLoader }, { RoomEnvironment }] = await Promise.all([
        import('three'), import('three/addons/loaders/SVGLoader.js'), import('three/addons/environments/RoomEnvironment.js'), customElements.whenDefined('iconify-icon')
    ]);
    const canvas = stage.querySelector('canvas');
    const renderer = new T.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = T.NeutralToneMapping;

    const envMap = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
    const logos = await Promise.all(items.map(async (item, i) => {
        const icon = item.querySelector('iconify-icon');
        return {
            item, icon, group: await createLogo(T, SVGLoader, icon.getAttribute('icon'), envMap),
            reach: i && INNER + (1 - INNER) * (i - 1) / (items.length - 2),
            // 세 칸씩 건너뛰며 놓아 이웃한 궤도의 로고끼리 멀리 떨어뜨린다
            // shortcut: 도는 툴의 개수가 3의 배수면 로고가 겹친다, 그때는 3을 그 개수와 공약수가 없는 수로 바꾼다
            angle: (i - 1) * 3 / (items.length - 1) * TURN + .35,
            size: 0, label: 0, spin: reducedMotion() ? 0 : TURN, near: 0, x: 0, y: 0, half: 0, depth: 0, nameX: 0, nameY: 0
        };
    }));
    const sun = logos[0], planets = logos.slice(1);

    const scene = new T.Scene(), camera = new T.PerspectiveCamera(), glow = createGlow(T);
    scene.background = new T.Color('#07080d');
    const front = new T.DirectionalLight('#eef4ff', 1.5);
    front.position.set(-.3, .7, 1);
    const sunlight = new T.PointLight('#4db8ff', .6, 0, 0); // 가운데에서 퍼지는 빛이 로고의 안쪽 옆면에 걸린다
    const halo = new T.Sprite(new T.SpriteMaterial({ map: glow, color: '#2f9fea', opacity: .85, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    sun.group.traverse(({ material }) => material?.emissive.set('#16303f'));
    const circle = new T.BufferGeometry().setFromPoints(Array.from({ length: 256 }, (_, i) => new T.Vector3(Math.cos(i / 256 * TURN), 0, Math.sin(i / 256 * TURN))));
    planets.forEach(planet => {
        planet.orbit = new T.LineLoop(circle, new T.LineBasicMaterial({ color: '#4a5d6d', depthTest: false, depthWrite: false }));
        planet.orbit.renderOrder = -1; // 가장 먼저 그려서 선이 로고 위로 지나가지 않게 한다
    });
    scene.add(createSky(T, glow), halo, front, sunlight, ...planets.map(planet => planet.orbit), ...logos.map(logo => logo.group));

    let width = 0, height = 0, radiusX = 0, radiusZ = 0, visible = false, running = false, lastFrame = 0, active = null, speed = 1, turned = 0;
    const view = { x: 0, y: 0 }, target = { x: 0, y: 0 }, point = new T.Vector3();

    const layout = () => {
        const box = stage.getBoundingClientRect();
        if (!box.width || !box.height) return;
        ({ width, height } = box);
        renderer.setSize(width, height, false);
        camera.fov = 2 * Math.atan(height / 2 / CAMERA) * 180 / Math.PI; // 가운데 깊이에서 1단위 = 1px
        camera.aspect = width / height;
        camera.near = 100;
        camera.far = CAMERA * 3;
        camera.updateProjectionMatrix();
        logos.forEach(logo => { logo.size = logo.icon.offsetHeight; logo.label = logo.item.offsetWidth / 2 + 8; });
        radiusX = Math.min((width / 2 - planets[0].size * .9) / 1.05, 640); // 1.05는 앞쪽이 원근으로 넓어지는 만큼
        radiusZ = height * .28 / Math.sin(PITCH);
        planets.forEach(planet => planet.orbit.scale.set(radiusX * planet.reach, 1, radiusZ * planet.reach));
        halo.scale.setScalar(sun.size * 6.5);
    };

    // 로고 아래에 이름을 놓고, 앞을 지나가는 다른 로고나 그 이름과 겹치면 이름을 숨긴다.
    // 이름끼리 겹칠 때 가운데 툴의 이름은 양보하지 않는다
    const placeLabels = () => {
        logos.forEach(logo => {
            logo.depth = point.copy(logo.group.position).applyMatrix4(camera.matrixWorldInverse).z;
            const scale = CAMERA / -logo.depth;
            point.copy(logo.group.position).project(camera);
            logo.half = logo.size * scale * (1 + logo.near * .18) / 2;
            logo.x = (point.x + 1) / 2 * width;
            logo.y = (1 - point.y) / 2 * height;
            logo.nameX = Math.max(logo.label, Math.min(width - logo.label, logo.x));
            logo.nameY = logo.y + logo.half + LABEL_GAP;
        });
        logos.forEach(logo => {
            const covered = logos.some(other => {
                const nearer = other.depth > logo.depth;
                return nearer && Math.abs(other.x - logo.x) < other.half * .8 + logo.label * .6 && Math.abs(other.y - logo.nameY - 10) < other.half + 6
                    || logo !== sun && (nearer || other === sun) && Math.abs(other.nameX - logo.nameX) < other.label + logo.label - 12 && Math.abs(other.nameY - logo.nameY) < LABEL_HEIGHT;
            });
            logo.item.style.transform = `translate(${logo.nameX}px, ${logo.nameY}px) translateX(-50%)`;
            logo.item.style.opacity = covered ? 0 : 1;
            logo.icon.style.scale = logo.half * 2 / logo.size; // 보이지 않는 아이콘이 마우스를 받는 영역이다
        });
    };

    const frame = now => {
        running = visible;
        if (!running) return;
        // 60Hz 기준 비율을 모니터 주사율에 맞춘다. 240Hz에서도 같은 속도로 움직인다
        const elapsed = Math.min(now - lastFrame, 66), ease = rate => 1 - (1 - rate) ** (elapsed / 16.7), still = reducedMotion();
        lastFrame = now;
        speed = still ? 0 : speed + ((active ? 0 : 1) - speed) * ease(.08); // 로고를 가리키는 동안 궤도를 멈춘다
        turned += elapsed / ORBIT_MS * TURN * speed;
        view.x += ((still ? 0 : target.x) - view.x) * ease(.05);
        view.y += ((still ? 0 : target.y) - view.y) * ease(.05);

        const pitch = PITCH + view.y * .1, yaw = view.x * .16;
        camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(CAMERA);
        camera.lookAt(0, -height * .05, 0); // 앞쪽 궤도가 더 크게 보이는 만큼 가운데를 위로 올린다
        camera.updateMatrixWorld();
        halo.position.copy(camera.position).multiplyScalar(-.4); // 항상 모든 로고의 뒤에 두어 로고 색을 덮지 않게 한다

        logos.forEach(logo => {
            logo.near += ((logo === active && !still ? 1 : 0) - logo.near) * ease(.12);
            logo.spin -= logo.spin * ease(.055);
            const angle = logo.angle + turned;
            if (logo !== sun) logo.group.position.set(Math.cos(angle) * radiusX * logo.reach, 0, Math.sin(angle) * radiusZ * logo.reach);
            logo.group.scale.setScalar(logo.size * (1 + logo.near * .18));
            const facing = logo === sun ? Math.sin(turned * 6) * .35 : Math.atan2(-logo.group.position.x, 700) * .8; // 로고는 가운데를 바라본다
            logo.group.rotation.set(-pitch * .6, facing + logo.spin, 0);
        });
        renderer.render(scene, camera);
        placeLabels();
        requestAnimationFrame(frame);
    };

    new ResizeObserver(layout).observe(stage);
    new IntersectionObserver(entries => {
        visible = entries.at(-1).isIntersecting;
        if (visible && !running) { running = true; requestAnimationFrame(frame); }
    }).observe(stage);

    stage.addEventListener('pointermove', e => {
        const box = stage.getBoundingClientRect();
        target.x = (e.clientX - box.left) / width * 2 - 1;
        target.y = (e.clientY - box.top) / height * 2 - 1;
    });
    logos.forEach(logo => {
        logo.item.addEventListener('pointerenter', () => {
            active = logo;
            if (logo.spin < .05 && !reducedMotion()) logo.spin = TURN;
        });
        logo.item.addEventListener('pointerleave', () => { if (active === logo) active = null; });
    });
    canvas.addEventListener('webglcontextlost', () => {
        visible = false;
        stage.classList.remove('ready');
        logos.forEach(({ item, icon }) => [item, icon].forEach(element => element.removeAttribute('style')));
    });
    stage.classList.add('ready');
    layout();
}

// 이 구역에 가까워졌을 때만 three.js를 내려받는다.
// 작품 목록이 뜨기 전에는 페이지가 짧아 이 구역이 가까이 있으므로, 스크롤을 시작한 뒤부터 확인한다
const watch = () => new IntersectionObserver((entries, observer) => {
    if (!entries.at(-1).isIntersecting) return;
    observer.disconnect();
    createSystem().catch(err => console.error('Tool system failed', err));
}, { rootMargin: '600px' }).observe(stage);
if (scrollY) watch(); else addEventListener('scroll', watch, { once: true });
