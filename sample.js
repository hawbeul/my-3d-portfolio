// 화면 테스트용 샘플 카드. 관리자가 수정하면 같은 id로 Firestore에 저장된 내용이 우선한다.
// 모델: Battle Damaged Sci-fi Helmet, theblueturtle_ (CC BY-NC 4.0) / glTF 변환: ctxwing (CC BY 4.0)
export const SAMPLE_PROJECT = {
    id: 'sample-helmet',
    createdAt: 1798220242000,
    title: '샘플 헬멧',
    category: 'Hard Surface',
    mainImg: 'image/sample/final.png',
    normalImg: 'image/sample/normal.png',
    stages: { clay: 'image/sample/clay.png', wire: 'image/sample/wire.png', texture: 'image/sample/texture.png', final: 'image/sample/final.png' },
    videoUrl: 'https://youtu.be/aqz-KE-bpKQ',
    description: 'Sample card for testing this page, not my own work.\nModel: "Battle Damaged Sci-fi Helmet" by theblueturtle_ (CC BY-NC 4.0), glTF conversion by ctxwing (CC BY 4.0). Rendered as still images.\nVideo: Big Buck Bunny, Blender Foundation.',
    descriptionKo: '화면 테스트용 샘플이며 제 작업물이 아닙니다.\n모델: theblueturtle_의 "Battle Damaged Sci-fi Helmet" (CC BY-NC 4.0), glTF 변환 ctxwing (CC BY 4.0). 정지 이미지로 렌더링해 사용했습니다.\n영상: Big Buck Bunny, Blender Foundation',
    specs: 'Triangles: 15,452\nTextures: 2048 × 2048\nTime: e.g. 3 weeks\nTools: e.g. ZBrush, Maya\nRole: e.g. Solo project',
    specsKo: '트라이앵글: 15,452\n텍스처: 2048 × 2048\n작업 기간: 예: 3주\n사용 툴: 예: ZBrush, Maya\n담당 범위: 예: 개인 작업',
    gallery: []
};
