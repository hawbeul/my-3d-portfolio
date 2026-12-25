// 실행: node stage.test.mjs
import assert from 'node:assert/strict';
import { youtubeId, parseSpecs, isBrightened } from './stage.js';

for (const url of ['https://youtu.be/dQw4w9WgXcQ?si=x', 'https://www.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ&t=3', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ']) {
    assert.equal(youtubeId(url), 'dQw4w9WgXcQ', url);
}
assert.equal(youtubeId('https://vimeo.com/12345'), '');
assert.equal(youtubeId(undefined), '');

assert.deepEqual(parseSpecs('트라이앵글: 15,452\n\n 비율 ： 1:2 \n이름만'), [['트라이앵글', '15,452'], ['비율', '1:2']]);
assert.deepEqual(parseSpecs(undefined), []);

// 반구의 노멀을 그대로(Blender) 또는 sRGB로 밝혀서(Marmoset) 저장한 픽셀
const hemisphere = encode => {
    const pixels = [0, 0, 0, 0];
    for (let x = -.9; x <= .9; x += .1) for (let y = -.9; y <= .9; y += .1) {
        if (x * x + y * y < 1) pixels.push(...[x, y, Math.sqrt(1 - x * x - y * y)].map(v => Math.round(encode(v * .5 + .5) * 255)), 255);
    }
    return pixels;
};
assert.equal(isBrightened(hemisphere(c => c)), false);
assert.equal(isBrightened(hemisphere(c => c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055)), true);
assert.equal(isBrightened([0, 0, 0, 0]), false);
