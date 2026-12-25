// 실행: node stage.test.mjs
import assert from 'node:assert/strict';
import { youtubeId, parseSpecs } from './stage.js';

for (const url of ['https://youtu.be/dQw4w9WgXcQ?si=x', 'https://www.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ&t=3', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ']) {
    assert.equal(youtubeId(url), 'dQw4w9WgXcQ', url);
}
assert.equal(youtubeId('https://vimeo.com/12345'), '');
assert.equal(youtubeId(undefined), '');

assert.deepEqual(parseSpecs('트라이앵글: 15,452\n\n 비율 ： 1:2 \n이름만'), [['트라이앵글', '15,452'], ['비율', '1:2']]);
assert.deepEqual(parseSpecs(undefined), []);
